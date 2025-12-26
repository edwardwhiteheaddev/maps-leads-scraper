"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { signIn, useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { TopBar } from "../../components/TopBar";
import type { LeadRecord } from "../../types";

type CrmStatus = LeadRecord["crmStatus"];

export default function CrmPage() {
    const { data: session, status } = useSession();
    const storageMode = ((session?.user as any)?.storageMode === "download" ? "download" : "cloud") as "cloud" | "download";

    const [leads, setLeads] = useState<LeadRecord[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch("/api/crm/leads?limit=500", { credentials: "include" });
            if (!res.ok) {
                const text = await res.text();
                throw new Error(text || `Failed to load leads (${res.status})`);
            }
            const data = await res.json();
            setLeads(Array.isArray(data?.leads) ? data.leads : []);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to load leads");
            setLeads([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (status === "authenticated" && storageMode === "cloud") {
            load();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status, storageMode]);

    const updateLead = async (leadId: string, crmStatus: CrmStatus, crmNotes: string) => {
        const res = await fetch("/api/crm/leads", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ leadId, crmStatus, crmNotes })
        });
        if (!res.ok) {
            const text = await res.text();
            throw new Error(text || `Failed to update lead (${res.status})`);
        }
    };

    if (status !== "authenticated") {
        return (
            <Box sx={{ minHeight: "100vh" }}>
                <TopBar />
                <Container maxWidth="md" sx={{ py: 3 }}>
                    <Paper sx={{ p: 2.5 }}>
                        <Stack spacing={2}>
                            <Typography variant="h6">CRM</Typography>
                            <Alert severity="info">Sign in to access CRM.</Alert>
                            <Button variant="contained" onClick={() => signIn(undefined, { callbackUrl: "/crm" })} sx={{ alignSelf: "flex-start" }}>
                                Sign in
                            </Button>
                        </Stack>
                    </Paper>
                </Container>
            </Box>
        );
    }

    if (storageMode !== "cloud") {
        return (
            <Box sx={{ minHeight: "100vh" }}>
                <TopBar />
                <Container maxWidth="md" sx={{ py: 3 }}>
                    <Paper sx={{ p: 2.5 }}>
                        <Stack spacing={2}>
                            <Typography variant="h6">CRM</Typography>
                            <Alert severity="warning">CRM is disabled in Download-only mode. Enable Cloud storage in Settings.</Alert>
                            <Button href="/settings" variant="contained" sx={{ alignSelf: "flex-start" }}>
                                Go to Settings
                            </Button>
                        </Stack>
                    </Paper>
                </Container>
            </Box>
        );
    }

    return (
        <Box sx={{ minHeight: "100vh" }}>
            <TopBar />
            <Container maxWidth="lg" sx={{ py: 3 }}>
                <Paper sx={{ p: 2.5 }}>
                    <Stack spacing={1} sx={{ mb: 2 }}>
                        <Typography variant="h6">CRM</Typography>
                        <Typography variant="body2" color="text.secondary">
                            Basic lead tracking (cloud-only).
                        </Typography>
                    </Stack>

                    {loading && <Alert severity="info">Loading…</Alert>}
                    {error && <Alert severity="error">{error}</Alert>}

                    {!loading && !error && leads.length === 0 && <Alert severity="info">No leads yet.</Alert>}

                    {leads.length > 0 && (
                        <TableContainer component={Paper} variant="outlined" sx={{ backgroundColor: "rgba(255,255,255,0.03)" }}>
                            <Table size="small" stickyHeader>
                                <TableHead>
                                    <TableRow>
                                        <TableCell>Name</TableCell>
                                        <TableCell>Phone</TableCell>
                                        <TableCell>Email</TableCell>
                                        <TableCell>Website</TableCell>
                                        <TableCell>Status</TableCell>
                                        <TableCell>Notes</TableCell>
                                        <TableCell />
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {leads.map((lead) => (
                                        <CrmRow
                                            key={lead.id}
                                            lead={lead}
                                            onSave={async (crmStatus, crmNotes) => {
                                                await updateLead(lead.id, crmStatus, crmNotes);
                                                setLeads((prev) => prev.map((p) => (p.id === lead.id ? { ...p, crmStatus, crmNotes } : p)));
                                            }}
                                        />
                                    ))}
                                </TableBody>
                            </Table>
                        </TableContainer>
                    )}
                </Paper>
            </Container>
        </Box>
    );
}

function CrmRow({
    lead,
    onSave,
}: {
    lead: LeadRecord;
    onSave: (crmStatus: CrmStatus, crmNotes: string) => Promise<void>;
}) {
    const [crmStatus, setCrmStatus] = useState<CrmStatus>(lead.crmStatus);
    const [crmNotes, setCrmNotes] = useState<string>(lead.crmNotes);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        setCrmStatus(lead.crmStatus);
        setCrmNotes(lead.crmNotes);
    }, [lead.crmStatus, lead.crmNotes]);

    const save = async () => {
        setBusy(true);
        setError(null);
        try {
            await onSave(crmStatus, crmNotes);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Failed to save");
        } finally {
            setBusy(false);
        }
    };

    return (
        <TableRow hover>
            <TableCell sx={{ fontWeight: 650 }}>{lead.businessName}</TableCell>
            <TableCell sx={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace" }}>
                {lead.phone || "-"}
            </TableCell>
            <TableCell>{lead.email || "-"}</TableCell>
            <TableCell>
                {lead.websiteUrl ? (
                    <a href={lead.websiteUrl} target="_blank" rel="noopener noreferrer">
                        Link
                    </a>
                ) : (
                    "-"
                )}
            </TableCell>
            <TableCell sx={{ minWidth: 140 }}>
                <TextField
                    select
                    value={crmStatus}
                    onChange={(e) => setCrmStatus(e.target.value as CrmStatus)}
                    size="small"
                    fullWidth
                >
                    <MenuItem value="new">New</MenuItem>
                    <MenuItem value="contacted">Contacted</MenuItem>
                    <MenuItem value="qualified">Qualified</MenuItem>
                    <MenuItem value="unqualified">Unqualified</MenuItem>
                    <MenuItem value="converted">Converted</MenuItem>
                </TextField>
            </TableCell>
            <TableCell sx={{ minWidth: 240 }}>
                <Stack spacing={0.5}>
                    <TextField
                        value={crmNotes}
                        onChange={(e) => setCrmNotes(e.target.value)}
                        size="small"
                        fullWidth
                        placeholder="Notes"
                    />
                    {error && (
                        <Typography variant="caption" color="error">
                            {error}
                        </Typography>
                    )}
                </Stack>
            </TableCell>
            <TableCell>
                <Button variant="outlined" onClick={save} disabled={busy}>
                    Save
                </Button>
            </TableCell>
        </TableRow>
    );
}
