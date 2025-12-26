"use client";

import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useEffect, useRef, useState } from "react";
import type { RunEvent } from "../types";

export function LiveLog({
    streamUrl,
    onEvent,
    onPreviewFrame,
}: {
    streamUrl?: string;
    onEvent?: (ev: RunEvent) => void;
    onPreviewFrame?: (frame: { mime: string; base64: string; label?: string }) => void;
}) {
    const [events, setEvents] = useState<RunEvent[]>([]);
    const [connectionStatus, setConnectionStatus] = useState<"connecting" | "connected" | "error">("connecting");
    const [errorMessage, setErrorMessage] = useState<string>("");
    const hasConnectedRef = useRef(false);
    const lastErrorAtRef = useRef<number>(0);
    const onEventRef = useRef<typeof onEvent>(onEvent);
    const onPreviewFrameRef = useRef<typeof onPreviewFrame>(onPreviewFrame);

    useEffect(() => {
        onEventRef.current = onEvent;
    }, [onEvent]);

    useEffect(() => {
        onPreviewFrameRef.current = onPreviewFrame;
    }, [onPreviewFrame]);

    useEffect(() => {
        if (!streamUrl) {
            setEvents([]);
            setConnectionStatus("connecting");
            return;
        }

        // Do not include `onEvent` in this effect's deps; it would recreate the EventSource
        // on every parent render. We keep the latest callback in a ref instead.
        const evtSrc = new EventSource(streamUrl, { withCredentials: true });

        evtSrc.onopen = () => {
            hasConnectedRef.current = true;
            setConnectionStatus("connected");
            setErrorMessage("");
        };

        const extractBase64 = (payload: any): string => {
            if (typeof payload?.base64 === "string") return payload.base64;
            if (typeof payload?.b64 === "string") return payload.b64;
            return "";
        };

        evtSrc.onmessage = (e) => {
            try {
                const data = JSON.parse(e.data) as RunEvent;

                // Special-case screenshot frames so we don't dump base64 into the log.
                if (data?.event === "screenshot_ready") {
                    const payload: any = (data as any).payload;
                    const base64 = extractBase64(payload);
                    const mime = typeof payload?.mime === "string" ? payload.mime : "image/jpeg";
                    const label = typeof payload?.label === "string" ? payload.label : "";

                    // Guardrail: don't push massive frames to the UI.
                    if (base64 && base64.length <= 1_500_000) {
                        onPreviewFrameRef.current?.({ mime, base64, label });
                    }

                    const b64Len = base64 ? base64.length : 0;
                    const sanitized: RunEvent = {
                        ...data,
                        payload: {
                            mime: payload?.mime,
                            label: payload?.label,
                            ts: payload?.ts,
                            bytesBase64: b64Len,
                        } as any,
                    };
                    setEvents((prev) => [...prev.slice(-200), sanitized]);
                    onEventRef.current?.(sanitized);
                    return;
                }

                setEvents((prev) => [...prev.slice(-200), data]);
                onEventRef.current?.(data);
            } catch (err) {
                console.error("Failed to parse SSE message:", err, e.data);
                const raw = typeof e.data === "string" ? e.data : String(e.data);
                const truncated = raw.length > 500 ? raw.slice(0, 500) + "…" : raw;
                setEvents((prev) => [...prev.slice(-200), { event: "parse_error", payload: { raw: truncated, error: String(err) } }]);
            }
        };

        evtSrc.onerror = (err) => {
            // EventSource provides an opaque Event object; avoid noisy console errors.
            console.warn("SSE error:", err);

            // EventSource fires `onerror` for many reasons (transient network blips, server restarts,
            // 404 responses, etc.) and doesn't expose HTTP status. If we've connected at least once,
            // treat this as a reconnecting state unless the connection is fully CLOSED.
            const readyState = evtSrc.readyState;
            const now = Date.now();

            if (hasConnectedRef.current && readyState !== EventSource.CLOSED) {
                setConnectionStatus("connecting");
                setErrorMessage("Reconnecting…");
                return;
            }

            setConnectionStatus("error");
            setErrorMessage("Connection error - check if scraper is running");

            // Avoid spamming duplicate error events.
            if (now - lastErrorAtRef.current > 1500) {
                lastErrorAtRef.current = now;
                setEvents((prev) => [...prev, { event: "connection_error", payload: { message: "Stream connection failed" } }]);
            }
        };

        return () => {
            evtSrc.close();
        };
    }, [streamUrl]);

    const statusLabel =
        connectionStatus === "connecting" ? "Connecting" : connectionStatus === "connected" ? "Connected" : "Error";
    const statusColor = connectionStatus === "error" ? "error" : connectionStatus === "connected" ? "success" : "default";

    return (
        <Stack spacing={1}>
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                <Chip size="small" variant="outlined" color={statusColor} label={statusLabel} />
                {connectionStatus === "error" && (
                    <Typography variant="caption" color="error">
                        {errorMessage || "Connection error"}
                    </Typography>
                )}
            </Stack>

            <Box
                sx={{
                    border: 1,
                    borderColor: "divider",
                    borderRadius: 2,
                    p: 1.5,
                    height: 360,
                    overflow: "auto",
                    backgroundColor: "rgba(255,255,255,0.04)",
                    fontFamily:
                        "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
                    fontSize: 12,
                }}
            >
                {events.length === 0 && streamUrl && (
                    <Typography component="div" sx={{ color: connectionStatus === "error" ? "error.light" : "text.secondary" }}>
                        {connectionStatus === "connecting" && "Connecting to stream..."}
                        {connectionStatus === "connected" && "Connected. Waiting for events..."}
                        {connectionStatus === "error" && (errorMessage || "Connection error")}
                    </Typography>
                )}

                {events.map((ev, idx) => (
                    <Typography key={idx} component="div" sx={{ mb: 0.75, color: "text.secondary", wordBreak: "break-word" }}>
                        <Box
                            component="span"
                            sx={{
                                fontWeight: 800,
                                color: ev.event.includes("error") ? "error.light" : "text.primary",
                            }}
                        >
                            {ev.event}
                        </Box>{" "}
                        {ev.payload ? <Box component="span" sx={{ opacity: 0.85 }}>{JSON.stringify(ev.payload)}</Box> : ""}
                    </Typography>
                ))}
            </Box>
        </Stack>
    );
}
