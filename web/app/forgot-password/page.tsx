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
import { useState } from "react";
import { TopBar } from "../../components/TopBar";

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState("");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);

    const submit = async () => {
        setBusy(true);
        setMessage(null);
        try {
            await fetch("/api/auth/forgot-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email })
            });
            setMessage("If an account exists for that email, a reset link has been sent.");
        } catch {
            setMessage("If an account exists for that email, a reset link has been sent.");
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
                                Forgot password
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                Enter your email and we’ll send a reset link.
                            </Typography>
                        </Box>

                        {message && <Alert severity="info">{message}</Alert>}

                        <TextField
                            label="Email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            autoComplete="email"
                        />

                        <Button variant="contained" onClick={submit} disabled={busy || !email}>
                            Send reset link
                        </Button>

                        <Typography variant="body2" color="text.secondary">
                            Remembered it? <Link href="/login">Sign in</Link>
                        </Typography>
                    </Stack>
                </Paper>
            </Container>
        </Box>
    );
}
