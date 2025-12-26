import { EventEmitter } from "events";
import fs from "fs/promises";

export function createSseResponse(emitter: EventEmitter) {
    const encoder = new TextEncoder();
    let isClosed = false;
    let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
    let onEvent: ((payload: unknown) => void) | null = null;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const stream = new ReadableStream({
        start(ctrl) {
            controller = ctrl;
            console.log("SSE stream started");

            const send = (data: unknown) => {
                if (isClosed || !controller) {
                    console.log("SSE: Skipping send on closed controller");
                    return;
                }

                try {
                    const message = `data: ${JSON.stringify(data)}\n\n`;
                    console.log("SSE sending:", message.substring(0, 100));
                    controller.enqueue(encoder.encode(message));
                } catch (err) {
                    console.error("SSE enqueue error:", err);
                    if (!isClosed) {
                        isClosed = true;
                        controller?.close();
                    }
                }
            };

            onEvent = (payload: unknown) => {
                console.log("SSE event received from emitter:", payload);
                send(payload);
            };

            emitter.on("event", onEvent);

            // Send initial connection event
            send({ event: "sse_connected", payload: { message: "Stream connected successfully" } });

            // Keep-alive: comment lines are ignored by EventSource but prevent idle timeouts.
            heartbeat = setInterval(() => {
                if (isClosed || !controller) return;
                try {
                    controller.enqueue(encoder.encode(`: ping\n\n`));
                } catch {
                    // ignore
                }
            }, 15000);
        },
        cancel() {
            console.log("SSE stream cancelled by client");
            isClosed = true;

            if (heartbeat) {
                clearInterval(heartbeat);
                heartbeat = null;
            }

            if (onEvent) {
                emitter.off("event", onEvent);
                onEvent = null;
            }

            try {
                controller?.close();
            } catch {
                // ignore
            }
        }
    });

    return new Response(stream, {
        status: 200,
        headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    });
}

export function createSseTailResponseFromNdjsonFile(filePath: string) {
    const encoder = new TextEncoder();
    let isClosed = false;
    let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
    let fileHandle: Awaited<ReturnType<typeof fs.open>> | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let offset = 0;
    let carry = "";

    const stream = new ReadableStream({
        start(ctrl) {
            controller = ctrl;

            const send = (data: unknown) => {
                if (isClosed || !controller) return;
                try {
                    const message = `data: ${JSON.stringify(data)}\n\n`;
                    controller.enqueue(encoder.encode(message));
                } catch {
                    // ignore
                }
            };

            send({ event: "sse_connected", payload: { message: "Stream connected successfully" } });

            const pump = async () => {
                if (isClosed || !fileHandle) return;

                try {
                    const stat = await fileHandle.stat();
                    const size = Number(stat.size);
                    if (size <= offset) return;

                    // Read new bytes in manageable chunks.
                    while (!isClosed && offset < size) {
                        const toRead = Math.min(64 * 1024, size - offset);
                        const buf = Buffer.alloc(toRead);
                        const { bytesRead } = await fileHandle.read(buf, 0, toRead, offset);
                        if (bytesRead <= 0) break;
                        offset += bytesRead;

                        carry += buf.subarray(0, bytesRead).toString("utf-8");
                        const lines = carry.split(/\r?\n/);
                        carry = lines.pop() || "";

                        for (const line of lines) {
                            const trimmed = line.trim();
                            if (!trimmed) continue;
                            try {
                                const parsed = JSON.parse(trimmed);
                                send(parsed);
                            } catch (err) {
                                send({ event: "parse_error", payload: { line: trimmed, error: String(err) } });
                            }
                        }
                    }
                } catch (err) {
                    send({ event: "stream_error", payload: { message: "Failed to read event log", error: String(err) } });
                }
            };

            void (async () => {
                try {
                    fileHandle = await fs.open(filePath, "r");
                    await pump();
                    poll = setInterval(() => {
                        void pump();
                    }, 500);
                } catch (err) {
                    send({ event: "stream_error", payload: { message: "Event log not available", error: String(err) } });
                    try {
                        ctrl.close();
                    } catch {
                        // ignore
                    }
                }
            })();
        },
        cancel() {
            isClosed = true;
            if (poll) {
                clearInterval(poll);
                poll = null;
            }
            if (fileHandle) {
                void fileHandle.close();
                fileHandle = null;
            }
            try {
                controller?.close();
            } catch {
                // ignore
            }
        }
    });

    return new Response(stream, {
        status: 200,
        headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    });
}
