"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { signIn, useSession } from "next-auth/react";
import Link from "next/link";
import { TopBar } from "../../components/TopBar";

export default function UserPage() {
    const { data: session, status } = useSession();

    const paid = Boolean((session?.user as any)?.paid);
    const storageMode = ((session?.user as any)?.storageMode === "download" ? "download" : "cloud") as "cloud" | "download";

    return (
        <Box sx={{ minHeight: "100vh" }}>
            <TopBar />
            <Container maxWidth="md" sx={{ py: 3 }}>
                <Paper sx={{ p: 2.5 }}>
                    <Stack spacing={2}>
                        <Box>
                            <Typography variant="h6">User</Typography>
                            <Typography variant="body2" color="text.secondary">
                                Account summary.
                            </Typography>
                        </Box>

                        {status !== "authenticated" ? (
                            <Stack spacing={1}>
                                <Alert severity="info">Sign in to view your account details.</Alert>
                                <Button variant="contained" onClick={() => signIn(undefined, { callbackUrl: "/user" })} sx={{ alignSelf: "flex-start" }}>
                                    Sign in
                                </Button>
                            </Stack>
                        ) : (
                            <Stack spacing={1}>
                                <Typography><strong>Email:</strong> {session?.user?.email}</Typography>
                                <Typography><strong>Paid:</strong> {paid ? "Yes" : "No"}</Typography>
                                <Typography><strong>Storage mode:</strong> {storageMode === "cloud" ? "Cloud" : "Download-only"}</Typography>
                                <Button component={Link} href="/settings" variant="outlined" sx={{ alignSelf: "flex-start" }}>
                                    Open settings
                                </Button>
                            </Stack>
                        )}
                    </Stack>
                </Paper>
            </Container>
        </Box>
    );
}
