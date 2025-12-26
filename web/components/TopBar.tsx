"use client";

import CancelIcon from "@mui/icons-material/Cancel";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { signIn, signOut, useSession } from "next-auth/react";
import Link from "next/link";

export function TopBar({
    runId,
    onCancel,
}: {
    runId?: string | null;
    onCancel?: () => void;
}) {
    const { data: session, status } = useSession();

    const storageMode = (session?.user as any)?.storageMode as ("cloud" | "download" | undefined);
    const crmEnabled = status === "authenticated" && storageMode !== "download";

    return (
        <AppBar position="sticky" elevation={0}>
            <Toolbar sx={{ gap: 2 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="h6" noWrap>
                        Maps Leads Scraper
                    </Typography>
                    <Typography variant="body2" color="text.secondary" noWrap>
                        Run scrapes, review leads, and manage CRM.
                    </Typography>
                </Box>

                <Stack direction="row" spacing={1} alignItems="center" sx={{ display: { xs: "none", sm: "flex" } }}>
                    <Button component={Link} href="/" variant="text">
                        Home
                    </Button>
                    <Button component={Link} href="/crm" variant="text" disabled={!crmEnabled}>
                        CRM
                    </Button>
                    <Button component={Link} href="/settings" variant="text">
                        Settings
                    </Button>
                    <Button component={Link} href="/user" variant="text">
                        User
                    </Button>
                </Stack>

                {runId && onCancel && (
                    <Button color="error" variant="outlined" startIcon={<CancelIcon />} onClick={onCancel}>
                        Cancel run
                    </Button>
                )}

                {status === "authenticated" ? (
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ ml: 1 }}>
                        <Typography variant="body2" color="text.secondary" noWrap sx={{ maxWidth: 220 }}>
                            {session?.user?.email || (session?.user as any)?.id}
                        </Typography>
                        <Button
                            variant="outlined"
                            onClick={() => signOut({ callbackUrl: window.location.origin })}
                            sx={{ whiteSpace: "nowrap" }}
                        >
                            Sign out
                        </Button>
                    </Stack>
                ) : (
                    <Button
                        variant="contained"
                        onClick={() => signIn(undefined, { callbackUrl: window.location.href })}
                        sx={{ ml: 1, whiteSpace: "nowrap" }}
                    >
                        Sign in
                    </Button>
                )}
            </Toolbar>
        </AppBar>
    );
}
