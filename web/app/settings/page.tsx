"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import FormControlLabel from "@mui/material/FormControlLabel";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { TopBar } from "../../components/TopBar";

export default function SettingsPage() {
    const { data: session, status, update } = useSession();
    const router = useRouter();

    const currentMode = ((session?.user as any)?.storageMode === "download" ? "download" : "cloud") as "cloud" | "download";
    const [cloudEnabled, setCloudEnabled] = useState(currentMode === "cloud");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);

    useEffect(() => {
        setCloudEnabled(currentMode === "cloud");
    }, [currentMode]);

    const save = async () => {
        setBusy(true);
        setMessage(null);
        try {
            if (status !== "authenticated") {
                setMessage("Please sign in first.");
                return;
            }

            const res = await fetch("/api/user/settings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ storageMode: cloudEnabled ? "cloud" : "download" })
            });

            if (!res.ok) {
                const text = await res.text();
                throw new Error(text || `Failed to save settings (${res.status})`);
            }

            // Refresh NextAuth session so UI updates immediately.
            try {
                await fetch("/api/auth/session", { credentials: "include" });
                await update?.();
            } catch {
                // ignore
            }
            router.refresh();
            setMessage("Saved.");
        } catch (err) {
            setMessage(err instanceof Error ? err.message : "Failed to save settings");
        } finally {
            setBusy(false);
        }
    };

    return (
        <Box sx={{ minHeight: "100vh" }}>
            <TopBar />
            <Container maxWidth="md" sx={{ py: 3 }}>
                <Paper sx={{ p: 2.5 }}>
                    <Stack spacing={2}>
                        <Box>
                            <Typography variant="h6">Settings</Typography>
                            <Typography variant="body2" color="text.secondary">
                                Configure storage behavior and CRM availability.
                            </Typography>
                        </Box>

                        {message && <Alert severity={message === "Saved." ? "success" : "info"}>{message}</Alert>}

                        <FormControlLabel
                            control={<Switch checked={cloudEnabled} onChange={(e) => setCloudEnabled(e.target.checked)} />}
                            label="Store results in cloud (recommended)"
                        />

                        <Alert severity="warning">
                            Cloud enabled: results are saved to Turso and shown in the grid/CRM. Downloads are disabled.
                            Download-only: results are downloadable files only; grid and CRM are disabled.
                        </Alert>

                        <Button variant="contained" onClick={save} disabled={busy} sx={{ alignSelf: "flex-start" }}>
                            Save
                        </Button>
                    </Stack>
                </Paper>
            </Container>
        </Box>
    );
}
