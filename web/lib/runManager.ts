import { ChildProcessWithoutNullStreams, spawn } from "child_process";
import { EventEmitter } from "events";
import fs from "fs/promises";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import { getRunRepo } from "../server/db/tursoRunRepository";
import { RunConfig, RunEvent, RunRecord, RunStatus, type StorageMode } from "../types";

const DEFAULT_TIMEOUT_SECONDS = 20 * 60;

const WORKER_URL = process.env.WORKER_URL;
const WORKER_SHARED_SECRET = process.env.WORKER_SHARED_SECRET;

class RunManager {
    private runs = new Map<string, RunRecord>();
    private streams = new Map<string, EventEmitter>();
    private children = new Map<string, ChildProcessWithoutNullStreams>();
    private timers = new Map<string, NodeJS.Timeout>();
    private artifactCleanupTimers = new Map<string, NodeJS.Timeout>();

    scheduleArtifactsCleanupForRun(runId: string, ownerKey: string | undefined, storageMode: StorageMode, delayMs: number) {
        const existing = this.artifactCleanupTimers.get(runId);
        if (existing) clearTimeout(existing);

        const t = setTimeout(() => {
            const safeOwnerKey = ownerKey || "";
            const runDirScoped = safeOwnerKey
                ? path.join(process.cwd(), "runs", safeOwnerKey, runId)
                : undefined;
            const runDirLegacy = path.join(process.cwd(), "runs", runId);
            const traceZip = path.join(process.cwd(), `trace-${runId}.zip`);
            if (runDirScoped) {
                void fs.rm(runDirScoped, { recursive: true, force: true }).catch(() => { });
            }
            void fs.rm(runDirLegacy, { recursive: true, force: true }).catch(() => { });
            void fs.rm(traceZip, { force: true }).catch(() => { });
            this.artifactCleanupTimers.delete(runId);
        }, delayMs);

        this.artifactCleanupTimers.set(runId, t);
    }

    async start(
        config: RunConfig,
        params: { ownerKey: string; userId: string; storageMode: StorageMode }
    ): Promise<RunRecord> {
        const id = uuidv4();
        const storageMode = params.storageMode;
        const run: RunRecord = {
            id,
            ownerKey: params.ownerKey,
            storageMode,
            status: "pending",
            config,
            createdAt: Date.now()
        };
        this.runs.set(id, run);
        const stream = new EventEmitter();
        this.streams.set(id, stream);

        const runDir = path.join(process.cwd(), "runs", params.ownerKey, id);
        const eventsLogPath = path.join(runDir, "events.ndjson");
        try {
            await fs.mkdir(runDir, { recursive: true });
            await fs.appendFile(eventsLogPath, "");
        } catch {
            // ignore
        }

        const timeoutSeconds = config.timeout_seconds || DEFAULT_TIMEOUT_SECONDS;
        const timer = setTimeout(() => this.cancel(id, "timeout"), timeoutSeconds * 1000);
        this.timers.set(id, timer);

        run.status = "running";
        run.startedAt = Date.now();
        console.log(`[RunManager] Starting run ${id}, emitting run_started event`);
        {
            const ev = { event: "run_started", payload: { runId: id } };
            stream.emit("event", ev);
            try {
                await fs.appendFile(eventsLogPath, JSON.stringify(ev) + "\n");
            } catch {
                // ignore
            }
        }

        if (storageMode === "cloud") {
            // Fire-and-forget schema creation / run row creation.
            // If DB is temporarily unavailable we still allow the run to proceed.
            try {
                const repo = getRunRepo();
                await repo.createRun({
                    id,
                    userId: params.userId,
                    createdAt: run.createdAt,
                    configJson: JSON.stringify({ ...config, storage_mode: storageMode })
                });
            } catch (err) {
                console.warn("[RunManager] Failed to create run record in Turso:", err);
            }
        }

        // Remote worker mode: do not spawn Python locally.
        if (WORKER_URL) {
            if (storageMode !== "cloud") {
                throw new Error("Worker mode only supports Cloud storage currently");
            }
            if (!WORKER_SHARED_SECRET) {
                throw new Error("WORKER_SHARED_SECRET is required when WORKER_URL is set");
            }

            try {
                const res = await fetch(`${WORKER_URL.replace(/\/$/, "")}/runs/start`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${WORKER_SHARED_SECRET}`
                    },
                    body: JSON.stringify({
                        runId: id,
                        ownerKey: params.ownerKey,
                        userId: params.userId,
                        storageMode,
                        config
                    })
                });
                if (!res.ok) {
                    const text = await res.text().catch(() => "");
                    throw new Error(`Worker rejected start (${res.status}): ${text}`);
                }
            } catch (err) {
                clearTimeout(timer);
                run.status = "failed";
                run.finishedAt = Date.now();
                const msg = err instanceof Error ? err.message : String(err);
                stream.emit("event", { event: "run_error", payload: { message: msg } });

                if (storageMode === "cloud") {
                    void (async () => {
                        try {
                            const repo = getRunRepo();
                            await repo.markRunFailed({
                                id,
                                userId: params.userId,
                                finishedAt: run.finishedAt ?? Date.now(),
                                error: msg
                            });
                        } catch {
                            // ignore
                        }
                    })();
                }
                this.cleanup(id);
                return run;
            }

            return run;
        }

        // Local mode: spawn Python scraper_runner.py
        const scraperPath = path.resolve(process.cwd(), "../scraper_runner.py");
        const pyBin = process.env.PYTHON_BIN || "python";

        const child = spawn(pyBin, [scraperPath], {
            stdio: ["pipe", "pipe", "pipe"],
            env: { ...process.env }
        });
        this.children.set(id, child);

        const writeConfig = JSON.stringify({ ...config, run_id: id, owner_key: params.ownerKey, storage_mode: storageMode });
        child.stdin.write(writeConfig + "\n");
        child.stdin.end();

        let stdoutBuffer = "";
        const handleStdoutLine = (line: string) => {
            if (!line) return;

            // Persist raw event line for cross-worker SSE fallback.
            void fs.appendFile(eventsLogPath, line + "\n").catch(() => { });

            try {
                const evt = JSON.parse(line) as RunEvent;
                console.log(`[RunManager] Parsed event:`, evt.event);
                stream.emit("event", evt);
                const makeUrl = (p?: string) => {
                    if (!p) return undefined;
                    const normalized = p.replace(/\\/g, "/");
                    return `/api/files?path=${encodeURIComponent(normalized)}`;
                };
                if (evt.event === "trace_ready" && evt.payload) {
                    if (storageMode === "download") {
                        run.outputPaths = { ...(run.outputPaths || {}), trace: makeUrl(evt.payload["trace"] as string) };
                    }
                }
                if (evt.event === "run_completed" && evt.payload) {
                    run.status = "completed";
                    run.finishedAt = Date.now();

                    if (storageMode === "download") {
                        run.outputPaths = {
                            csv: makeUrl(evt.payload["csv"] as string),
                            xlsx: makeUrl(evt.payload["xlsx"] as string),
                            json: makeUrl(evt.payload["json"] as string),
                            trace: run.outputPaths?.trace
                        };

                        // Keep disk clean: give a grace period for downloads, then remove artifacts.
                        this.scheduleArtifactsCleanupForRun(id, params.ownerKey, storageMode, 30 * 60 * 1000);
                    } else {
                        // Cloud: persist results to Turso and clean up local artifacts.
                        const jsonPathRaw = evt.payload["json"] as string | undefined;
                        const jsonPath = jsonPathRaw ? jsonPathRaw.replace(/\\/g, "/") : undefined;
                        if (jsonPath) {
                            void (async () => {
                                try {
                                    const repo = getRunRepo();
                                    const abs = path.resolve(process.cwd(), jsonPath);
                                    const text = await fs.readFile(abs, "utf-8");
                                    const rows = JSON.parse(text) as any[];

                                    const leads = (Array.isArray(rows) ? rows : []).map((r) => ({
                                        businessName: String(r.business_name || ""),
                                        businessCategory: String(r.business_category || ""),
                                        address: String(r.address || ""),
                                        city: String(r.city || ""),
                                        phone: String(r.phone || ""),
                                        email: String(r.email || ""),
                                        websiteUrl: String(r.website_url || ""),
                                        hoursOfOperation: String(r.hours_of_operation || "")
                                    }));

                                    await repo.replaceLeadsForRun({
                                        runId: id,
                                        userId: params.userId,
                                        leads
                                    });

                                    const statsJson = JSON.stringify({
                                        totalLeads: leads.length,
                                        totalQueries: Number(run.stats?.totalQueries ?? 0)
                                    });

                                    await repo.markRunCompleted({
                                        id,
                                        userId: params.userId,
                                        finishedAt: run.finishedAt ?? Date.now(),
                                        statsJson
                                    });

                                    // Remove local files after a short delay to keep disk clean,
                                    // while still allowing the UI to tail the fallback SSE log.
                                    this.scheduleArtifactsCleanupForRun(id, params.ownerKey, storageMode, 60 * 1000);
                                } catch (err) {
                                    console.warn("[RunManager] Failed to persist cloud run:", err);
                                }
                            })();
                        }
                    }
                }
                if (evt.event === "run_stats" && evt.payload) {
                    run.stats = {
                        totalLeads: Number(evt.payload["leads"] || 0),
                        totalQueries: Number(evt.payload["queries"] || 0)
                    };
                }
            } catch {
                const truncated = line.length > 500 ? line.slice(0, 500) + "…" : line;
                stream.emit("event", { event: "parse_error", payload: { line: truncated } });
            }
        };

        child.stdout.on("data", (chunk) => {
            const text = chunk.toString();
            console.log(`[RunManager] Received stdout from scraper:`, text.substring(0, 200));

            // IMPORTANT: stdout chunks can split mid-line (common for big base64 screenshot events).
            // Buffer until we have full newline-terminated JSON lines.
            stdoutBuffer += text;

            const parts = stdoutBuffer.split(/\r?\n/);
            stdoutBuffer = parts.pop() ?? "";

            for (const line of parts) {
                if (!line) continue;
                handleStdoutLine(line);
            }
        });

        child.stderr.on("data", (chunk) => {
            const message = chunk.toString();
            console.error(`[RunManager] Scraper stderr:`, message);
            stream.emit("event", { event: "stderr", payload: { message } });
        });

        child.on("close", (code) => {
            console.log(`[RunManager] Scraper process closed with code ${code}`);
            clearTimeout(timer);

            const leftover = stdoutBuffer.trim();
            if (leftover) {
                // Best-effort flush of the final line if the process exits without a trailing newline.
                handleStdoutLine(leftover);
                stdoutBuffer = "";
            }

            if (run.status === "running") {
                run.status = code === 0 ? "completed" : "failed";
                run.finishedAt = Date.now();
            }
            stream.emit("event", { event: "run_closed", payload: { code } });

            // Best-effort cleanup for failed/cancelled runs.
            if (run.storageMode === "cloud") {
                this.scheduleArtifactsCleanupForRun(id, params.ownerKey, run.storageMode, 60 * 1000);
            } else if (run.storageMode === "download") {
                this.scheduleArtifactsCleanupForRun(id, params.ownerKey, run.storageMode, 30 * 60 * 1000);
            }

            this.cleanup(id);
        });

        child.on("error", (err) => {
            console.error(`[RunManager] Scraper process error:`, err);
            clearTimeout(timer);
            run.status = "failed";
            run.finishedAt = Date.now();
            stream.emit("event", { event: "run_error", payload: { message: err.message } });

            if (storageMode === "cloud") {
                void (async () => {
                    try {
                        const repo = getRunRepo();
                        await repo.markRunFailed({
                            id,
                            userId: params.userId,
                            finishedAt: run.finishedAt ?? Date.now(),
                            error: err.message
                        });
                    } catch {
                        // ignore
                    }
                })();
            }

            this.cleanup(id);

            // Best-effort cleanup for errored runs.
            if (run.storageMode === "cloud") {
                this.scheduleArtifactsCleanupForRun(id, params.ownerKey, run.storageMode, 60 * 1000);
            } else if (run.storageMode === "download") {
                this.scheduleArtifactsCleanupForRun(id, params.ownerKey, run.storageMode, 30 * 60 * 1000);
            }
        });

        return run;
    }

    stream(runId: string): EventEmitter | undefined {
        return this.streams.get(runId);
    }

    get(runId: string): RunRecord | undefined {
        return this.runs.get(runId);
    }

    cancel(runId: string, reason = "cancelled") {
        const child = this.children.get(runId);
        if (child) {
            child.kill("SIGTERM");
        } else if (WORKER_URL && WORKER_SHARED_SECRET) {
            void fetch(`${WORKER_URL.replace(/\/$/, "")}/runs/${encodeURIComponent(runId)}/cancel`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${WORKER_SHARED_SECRET}`
                },
                body: JSON.stringify({ reason })
            }).catch(() => { });
        }
        const run = this.runs.get(runId);
        if (run && run.status === "running") {
            run.status = "cancelled" as RunStatus;
            run.finishedAt = Date.now();
            const stream = this.streams.get(runId);
            stream?.emit("event", { event: "run_cancelled", payload: { reason } });

            const existing = this.artifactCleanupTimers.get(runId);
            if (existing) clearTimeout(existing);
            const storageMode: StorageMode = run.storageMode ?? "cloud";
            const delayMs = storageMode === "download" ? 30 * 60 * 1000 : 60 * 1000;
            const ownerKey = run.ownerKey;
            this.scheduleArtifactsCleanupForRun(runId, ownerKey, storageMode, delayMs);
        }
        const timer = this.timers.get(runId);
        if (timer) clearTimeout(timer);
        this.cleanup(runId);
    }

    private cleanup(runId: string) {
        this.children.delete(runId);
        const timer = this.timers.get(runId);
        if (timer) clearTimeout(timer);
        this.timers.delete(runId);
    }

    deleteRun(runId: string): void {
        const run = this.runs.get(runId);
        if (run) {
            // Clean up any active processes
            const child = this.children.get(runId);
            if (child && !child.killed) {
                child.kill("SIGTERM");
            }
            // Clear timeout
            const timer = this.timers.get(runId);
            if (timer) clearTimeout(timer);

            const artifactTimer = this.artifactCleanupTimers.get(runId);
            if (artifactTimer) clearTimeout(artifactTimer);
            // Remove emitter listeners
            const emitter = this.streams.get(runId);
            if (emitter) {
                emitter.removeAllListeners();
            }
            // Delete from maps
            this.runs.delete(runId);
            this.streams.delete(runId);
            this.children.delete(runId);
            this.timers.delete(runId);
            this.artifactCleanupTimers.delete(runId);
        }
    }
}

declare global {
    // eslint-disable-next-line no-var
    var __mapsLeadsRunManager: RunManager | undefined;
}

export const runManager = globalThis.__mapsLeadsRunManager ?? (globalThis.__mapsLeadsRunManager = new RunManager());
