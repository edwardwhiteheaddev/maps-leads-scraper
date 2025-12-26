"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function RegisterPage() {
    const router = useRouter();

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const onSubmit = async () => {
        setBusy(true);
        setError(null);
        try {
            if (password !== confirm) {
                setError("Passwords do not match");
                return;
            }

            const res = await fetch("/api/auth/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password })
            });

            if (!res.ok) {
                let message = "Failed to register";
                try {
                    const data = await res.json();
                    message = data?.error || message;
                } catch {
                    const text = await res.text();
                    if (text) message = text;
                }
                setError(message);
                return;
            }

            const signInRes = await signIn("credentials", {
                email,
                password,
                redirect: false,
                callbackUrl: "/payment"
            });

            if (!signInRes || signInRes.error) {
                router.replace("/login");
                return;
            }

            router.replace("/payment");
        } finally {
            setBusy(false);
        }
    };

    return (
        <Container maxWidth="sm" sx={{ py: 6 }}>
            <Paper sx={{ p: 3 }}>
                <Stack spacing={2}>
                    <Box>
                        <Typography variant="h5" sx={{ fontWeight: 800 }}>
                            Create your account
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            Register to continue to payment.
                        </Typography>
                    </Box>

                    {error && <Alert severity="error">{error}</Alert>}

                    <TextField label="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                    <TextField
                        label="Password (min 8 chars)"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="new-password"
                    />
                    <TextField
                        label="Confirm password"
                        type="password"
                        value={confirm}
                        onChange={(e) => setConfirm(e.target.value)}
                        autoComplete="new-password"
                    />

                    <Button variant="contained" onClick={onSubmit} disabled={busy || !email || password.length < 8 || !confirm}>
                        Register
                    </Button>

                    <Typography variant="body2" color="text.secondary">
                        Already registered? <Link href="/login">Sign in</Link>
                    </Typography>
                </Stack>
            </Paper>
        </Container>
    );
}
