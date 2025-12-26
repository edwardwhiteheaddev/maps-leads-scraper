"use client";

import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Grid from "@mui/material/Grid";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { signIn, useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LiveLog } from "../components/LiveLog";
import { ResultsTable } from "../components/ResultsTable";
import { RunForm } from "../components/RunForm";
import { TopBar } from "../components/TopBar";
import type { RunConfig, RunEvent, RunRecord } from "../types";

export default function HomePage() {
    const { data: session, status } = useSession();
    const router = useRouter();
    const [runId, setRunId] = useState<string | null>(null);
    const [runStorageMode, setRunStorageMode] = useState<"cloud" | "download">("cloud");
    const [lastRun, setLastRun] = useState<RunRecord | undefined>();

    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [previewLabel, setPreviewLabel] = useState<string>("");
    const previewObjectUrlRef = useRef<string | null>(null);

    useEffect(() => {
        if (status === "authenticated" && (session?.user as any)?.paid === false) {
            router.replace("/payment");
        }
    }, [status, session, router]);

    useEffect(() => {
        const paid = (session?.user as any)?.paid;
        const storageMode = (session?.user as any)?.storageMode;
        if (status !== "authenticated" || paid === false) return;
        if (storageMode === "download") return;
        if (runId) return; // active run
        if (lastRun?.id) return;

        let cancelled = false;
        (async () => {
            try {
                const res = await fetch("/api/runs/latest", { credentials: "include" });
                if (!res.ok) return;
                const data = await res.json();
                if (cancelled) return;
                if (data?.run?.id) {
                    setLastRun(data.run as RunRecord);
                }
            } catch {
                // ignore
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [status, session, runId, lastRun?.id]);

    useEffect(() => {
        return () => {
            if (previewObjectUrlRef.current) {
                URL.revokeObjectURL(previewObjectUrlRef.current);
                previewObjectUrlRef.current = null;
            }
        };
    }, []);

    const handleStart = async (cfg: RunConfig) => {
        try {
            const effectiveMode = (cfg.storage_mode === "download" ? "download" : "cloud") as "cloud" | "download";
            setRunStorageMode(effectiveMode);

            const res = await fetch("/api/runs/start", {
                method: "POST",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(cfg)
            });

            if (res.status === 401) {
                await signIn(undefined, { callbackUrl: window.location.href });
                return;
            }

            if (res.status === 402) {
                router.push("/payment");
                return;
            }

            if (!res.ok) {
                const errorText = await res.text();
                throw new Error(`Failed to start run: ${res.status} ${errorText}`);
            }

            const data = await res.json();
            if (!data.runId) {
                throw new Error("No runId returned from API");
            }

            setRunId(data.runId);
            setLastRun({
                id: data.runId,
                status: "running",
                config: cfg,
                createdAt: Date.now(),
                startedAt: Date.now(),
                storageMode: effectiveMode,
            });
        } catch (error) {
            console.error("Error starting run:", error);
            alert(error instanceof Error ? error.message : "Failed to start run");
        }
    };

    const streamUrl = runId ? `/api/runs/${runId}/stream` : undefined;

    const handlePreviewFrame = (frame: { mime: string; base64: string; label?: string }) => {
        // Guardrail: don't render extremely large frames.
        if (!frame.base64 || frame.base64.length > 1_500_000) return;

        try {
            const binary = atob(frame.base64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            const blob = new Blob([bytes], { type: frame.mime || "image/jpeg" });

            if (previewObjectUrlRef.current) {
                URL.revokeObjectURL(previewObjectUrlRef.current);
                previewObjectUrlRef.current = null;
            }

            const url = URL.createObjectURL(blob);
            previewObjectUrlRef.current = url;
            setPreviewUrl(url);
            setPreviewLabel(frame.label || "");
        } catch {
            // ignore
        }
    };

    const handleLog = (ev: RunEvent) => {
        if (ev.event === "run_completed" && ev.payload) {
            if (runStorageMode === "download") {
                const wrap = (p?: unknown) => (typeof p === "string" ? `/api/files?path=${encodeURIComponent(p)}` : undefined);
                const payload = ev.payload;
                setLastRun((prev) => ({
                    ...(prev || { id: runId!, config: {} as RunConfig, status: "completed", createdAt: Date.now() }),
                    status: "completed",
                    finishedAt: Date.now(),
                    storageMode: "download",
                    outputPaths: {
                        csv: wrap(payload["csv"]),
                        xlsx: wrap(payload["xlsx"]),
                        json: wrap(payload["json"]),
                        trace: wrap(payload["trace"])
                    }
                }));
            } else {
                setLastRun((prev) => ({
                    ...(prev || { id: runId!, config: {} as RunConfig, status: "completed", createdAt: Date.now() }),
                    status: "completed",
                    finishedAt: Date.now(),
                    storageMode: "cloud",
                    outputPaths: undefined
                }));
            }

            // Stop streaming and remove the Cancel button.
            setRunId(null);
        }
        if (ev.event === "run_cancelled" || ev.event === "run_error" || ev.event === "run_closed") {
            setRunId(null);
        }
        if (ev.event === "run_stats" && ev.payload) {
            const payload = ev.payload;
            setLastRun((prev) => ({
                ...(prev || { id: runId!, config: {} as RunConfig, status: "running", createdAt: Date.now() }),
                stats: {
                    totalLeads: Number(payload["leads"] || 0),
                    totalQueries: Number(payload["queries"] || 0)
                }
            }));
        }
    };

    const userStorageMode = ((session?.user as any)?.storageMode === "download" ? "download" : "cloud") as "cloud" | "download";

    const canCancel = Boolean(runId && lastRun?.id === runId && lastRun?.status === "running");

    return (
        <Box sx={{ minHeight: "100vh" }}>
            <TopBar
                runId={canCancel ? runId : null}
                onCancel={
                    canCancel
                        ? () => fetch(`/api/runs/${runId}/cancel`, { method: "POST", credentials: "include" })
                        : undefined
                }
            />

            <Container maxWidth="lg" sx={{ py: 3 }}>
                <Grid container spacing={2}>
                    <Grid size={{ xs: 12, md: 7 }}>
                        <Paper sx={{ p: 2.5 }}>
                            <Stack spacing={0.5} sx={{ mb: 2 }}>
                                <Typography variant="h6">Run settings</Typography>
                                <Typography variant="body2" color="text.secondary">
                                    Configure the scrape
                                </Typography>
                            </Stack>
                            <RunForm onStart={handleStart} defaultStorageMode={userStorageMode} />
                        </Paper>
                    </Grid>

                    <Grid size={{ xs: 12, md: 5 }}>
                        <Stack spacing={2}>
                            <Paper sx={{ p: 2.5 }}>
                                <Stack spacing={0.5} sx={{ mb: 2 }}>
                                    <Typography variant="h6">Live preview</Typography>
                                    <Typography variant="body2" color="text.secondary">
                                        Latest screenshot frame
                                    </Typography>
                                </Stack>

                                {previewUrl ? (
                                    <Box
                                        sx={{
                                            border: 1,
                                            borderColor: "divider",
                                            borderRadius: 2,
                                            overflow: "hidden",
                                            backgroundColor: "rgba(255,255,255,0.03)",
                                        }}
                                    >
                                        <Box sx={{ px: 1.5, py: 1, borderBottom: 1, borderColor: "divider" }}>
                                            <Typography variant="caption" color="text.secondary">
                                                {previewLabel ? `Live preview — ${previewLabel}` : "Live preview"}
                                            </Typography>
                                        </Box>
                                        <Box
                                            component="img"
                                            src={previewUrl}
                                            alt={previewLabel || "Live preview"}
                                            sx={{ width: "100%", display: "block", maxHeight: 260, objectFit: "contain" }}
                                        />
                                    </Box>
                                ) : (
                                    <Paper
                                        variant="outlined"
                                        sx={{
                                            p: 2,
                                            borderStyle: "dashed",
                                            backgroundColor: "rgba(255,255,255,0.03)",
                                        }}
                                    >
                                        <Typography sx={{ fontWeight: 700 }}>No preview yet</Typography>
                                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                                            Start a run to receive screenshot frames.
                                        </Typography>
                                    </Paper>
                                )}
                            </Paper>

                            <Paper sx={{ p: 2.5 }}>
                                <Stack spacing={0.5} sx={{ mb: 2 }}>
                                    <Typography variant="h6">Live stream</Typography>
                                    <Typography variant="body2" color="text.secondary">
                                        Scraper events (SSE)
                                    </Typography>
                                </Stack>

                                {streamUrl ? (
                                    <LiveLog streamUrl={streamUrl} onEvent={handleLog} onPreviewFrame={handlePreviewFrame} />
                                ) : (
                                    <Paper
                                        variant="outlined"
                                        sx={{
                                            p: 2,
                                            borderStyle: "dashed",
                                            backgroundColor: "rgba(255,255,255,0.03)",
                                        }}
                                    >
                                        <Typography sx={{ fontWeight: 700 }}>No active run</Typography>
                                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                                            Start a run to see live logs.
                                        </Typography>
                                    </Paper>
                                )}
                            </Paper>
                        </Stack>
                    </Grid>

                    <Grid size={12}>
                        <Paper sx={{ p: 2.5 }}>
                            <Stack spacing={0.5} sx={{ mb: 2 }}>
                                <Typography variant="h6">Results</Typography>
                                <Typography variant="body2" color="text.secondary">
                                    Downloads, summary, and extracted leads
                                </Typography>
                            </Stack>
                            <ResultsTable run={lastRun} userStorageMode={userStorageMode} />
                        </Paper>
                    </Grid>
                </Grid>
            </Container>
        </Box>
    );
}
