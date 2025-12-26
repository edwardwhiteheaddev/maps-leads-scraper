"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { signIn, useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

export function LoginClient() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { status } = useSession();

    const callbackUrl = useMemo(() => searchParams.get("callbackUrl") || "/", [searchParams]);

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (status === "authenticated") {
            router.replace(callbackUrl);
        }
    }, [status, router, callbackUrl]);

    if (status === "authenticated") return null;

    const onSubmit = async () => {
        setBusy(true);
        setError(null);
        try {
            const res = await signIn("credentials", {
                email,
                password,
                redirect: false,
                callbackUrl
            });

            if (!res || res.error) {
                setError("Invalid email or password");
                return;
            }

            router.replace(res.url || callbackUrl);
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
                            Sign in
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            Use your registered email and password.
                        </Typography>
                    </Box>

                    {error && <Alert severity="error">{error}</Alert>}

                    <TextField label="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                    <TextField
                        label="Password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="current-password"
                    />

                    <Button variant="contained" onClick={onSubmit} disabled={busy || !email || !password}>
                        Sign in
                    </Button>

                    <Typography variant="body2" color="text.secondary">
                        Forgot your password? <Link href="/forgot-password">Reset it</Link>
                    </Typography>

                    <Typography variant="body2" color="text.secondary">
                        New here? <Link href="/register">Create an account</Link>
                    </Typography>
                </Stack>
            </Paper>
        </Container>
    );
}
