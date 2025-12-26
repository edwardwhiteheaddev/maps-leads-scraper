"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Container from "@mui/material/Container";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

export function ReturnClient() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { status } = useSession();

    const cancel = searchParams.get("cancel") === "1";
    const sessionId = useMemo(
        () => searchParams.get("session_id") || searchParams.get("checkout_id") || searchParams.get("id") || undefined,
        [searchParams]
    );

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const run = async () => {
            if (status === "unauthenticated") {
                router.replace("/login?callbackUrl=/payment");
                return;
            }
            if (cancel) {
                setLoading(false);
                setError("Payment was cancelled. Please try again.");
                return;
            }

            try {
                const res = await fetch(`/api/payments/confirm${sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : ""}`, {
                    method: "POST",
                    credentials: "include"
                });

                if (!res.ok) {
                    const text = await res.text();
                    setError(text || "Payment not confirmed. Please try again.");
                    setLoading(false);
                    return;
                }

                router.replace("/");
                router.refresh();
            } catch {
                setError("Payment confirmation failed. Please try again.");
                setLoading(false);
            }
        };

        run();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status]);

    return (
        <Container maxWidth="sm" sx={{ py: 6 }}>
            <Paper sx={{ p: 3 }}>
                <Stack spacing={2}>
                    <Box>
                        <Typography variant="h5" sx={{ fontWeight: 800 }}>
                            Finishing payment
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            Confirming your checkout…
                        </Typography>
                    </Box>

                    {loading && (
                        <Stack direction="row" spacing={1} alignItems="center">
                            <CircularProgress size={18} />
                            <Typography variant="body2" color="text.secondary">
                                Working…
                            </Typography>
                        </Stack>
                    )}

                    {error && <Alert severity="error">{error}</Alert>}

                    {!loading && error && (
                        <Button variant="contained" onClick={() => router.replace("/payment")}>
                            Try payment again
                        </Button>
                    )}
                </Stack>
            </Paper>
        </Container>
    );
}
