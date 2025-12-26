"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function PaymentPage() {
    const router = useRouter();
    const { data: session, status } = useSession();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [plan, setPlan] = useState<"monthly" | "annual">("monthly");

    const isPaid = Boolean((session?.user as any)?.paid);

    useEffect(() => {
        const qp = new URLSearchParams(window.location.search).get("plan") || "";
        setPlan(qp === "annual" ? "annual" : "monthly");
    }, []);

    useEffect(() => {
        if (status === "unauthenticated") {
            router.replace("/login?callbackUrl=/payment");
            return;
        }

        if (status === "authenticated" && isPaid) {
            router.replace("/");
        }
    }, [status, isPaid, router]);

    if (status === "unauthenticated") return null;
    if (status === "authenticated" && isPaid) return null;

    const startCheckout = async () => {
        setBusy(true);
        setError(null);
        try {
            const origin = window.location.origin;
            const res = await fetch("/api/payments/create", {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    plan,
                    quantity: 1,
                    successUrl: `${origin}/payment/return`,
                    cancelUrl: `${origin}/payment/return?cancel=1`,
                    customerEmail: session?.user?.email,
                    metadata: { email: session?.user?.email }
                })
            });

            if (!res.ok) {
                const text = await res.text();
                setError(text || `Failed to start checkout (${res.status})`);
                return;
            }

            const data = await res.json();
            if (!data.checkoutUrl) {
                setError("Payment provider did not return a checkoutUrl");
                return;
            }

            window.location.href = data.checkoutUrl;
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
                            Payment required
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            Complete payment to unlock the scraper.
                        </Typography>
                    </Box>

                    {error && <Alert severity="error">{error}</Alert>}

                    <Button variant="contained" onClick={startCheckout} disabled={busy || status !== "authenticated"}>
                        Pay now
                    </Button>
                </Stack>
            </Paper>
        </Container>
    );
}
