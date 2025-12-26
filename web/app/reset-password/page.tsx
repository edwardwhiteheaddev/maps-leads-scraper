"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import Link from "next/link";
import { useEffect, useState } from "react";
import { TopBar } from "../../components/TopBar";

export default function ResetPasswordPage() {
    const [token, setToken] = useState<string>("");
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);

    useEffect(() => {
        const t = new URLSearchParams(window.location.search).get("token") || "";
        setToken(t);
    }, []);

    const submit = async () => {
        setBusy(true);
        setError(null);
        try {
            if (!token) {
                setError("Missing reset token.");
                return;
            }
            if (password.length < 8) {
                setError("Password must be at least 8 characters.");
                return;
            }
            if (password !== confirm) {
                setError("Passwords do not match.");
                return;
            }

            const res = await fetch("/api/auth/reset-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token, password })
            });

            if (!res.ok) {
                const text = await res.text();
                setError(text || `Failed (${res.status})`);
                return;
            }

            setSuccess(true);
        } catch {
            setError("Failed to reset password.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <Box sx={{ minHeight: "100vh" }}>
            <TopBar />
            <Container maxWidth="sm" sx={{ py: 6 }}>
                <Paper sx={{ p: 3 }}>
                    <Stack spacing={2}>
                        <Box>
                            <Typography variant="h5" sx={{ fontWeight: 800 }}>
                                Reset password
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                Set a new password for your account.
                            </Typography>
                        </Box>

                        {!token && !success && (
                            <Alert severity="error">Missing reset token. Please request a new link.</Alert>
                        )}

                        {error && <Alert severity="error">{error}</Alert>}

                        {success ? (
                            <Alert severity="success">
                                Password updated. <Link href="/login">Sign in</Link>
                            </Alert>
                        ) : (
                            <>
                                <TextField
                                    label="New password (min 8 chars)"
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    autoComplete="new-password"
                                />
                                <TextField
                                    label="Confirm new password"
                                    type="password"
                                    value={confirm}
                                    onChange={(e) => setConfirm(e.target.value)}
                                    autoComplete="new-password"
                                />
                                <Button variant="contained" onClick={submit} disabled={busy || !token}>
                                    Set new password
                                </Button>

                                <Typography variant="body2" color="text.secondary">
                                    Need a new link? <Link href="/forgot-password">Request reset</Link>
                                </Typography>
                            </>
                        )}
                    </Stack>
                </Paper>
            </Container>
        </Box>
    );
}
