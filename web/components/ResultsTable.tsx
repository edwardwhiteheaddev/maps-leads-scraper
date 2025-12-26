"use client";

import DeleteIcon from "@mui/icons-material/Delete";
import DownloadIcon from "@mui/icons-material/Download";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { useEffect, useMemo, useState } from "react";
import type { LeadRecord, RunRecord, StorageMode } from "../types";

export function ResultsTable({ run, userStorageMode = "cloud" }: { run?: RunRecord; userStorageMode?: StorageMode }) {
    const [results, setResults] = useState<LeadRecord[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const effectiveMode: StorageMode = useMemo(() => {
        const r = run as any;
        return (r?.storageMode || r?.config?.storage_mode || userStorageMode) === "download" ? "download" : "cloud";
    }, [run, userStorageMode]);

    useEffect(() => {
        if (!run?.id) {
            setResults([]);
            return;
        }

        if (effectiveMode !== "cloud") {
            // Download-only: do not render grid.
            setResults([]);
            setError(null);
            setLoading(false);
            return;
        }

        if (run.status !== "completed") {
            setResults([]);
            setError(null);
            setLoading(false);
            return;
        }

        let cancelled = false;
        let attempt = 0;

        const fetchLeads = async () => {
            attempt += 1;
            if (attempt === 1) {
                setLoading(true);
                setError(null);
            }

            try {
                const res = await fetch(`/api/runs/${run.id}/leads`, { credentials: "include" });
                if (!res.ok) {
                    // Cloud persistence can lag slightly after run completion.
                    if ((res.status === 404 || res.status === 500) && attempt < 6) {
                        setError("Saving results to cloud…");
                        setTimeout(() => {
                            if (!cancelled) fetchLeads();
                        }, 1200);
                        return;
                    }
                    const text = await res.text();
                    throw new Error(text || `Failed to load leads (${res.status})`);
                }
                const data = await res.json();
                if (cancelled) return;
                setResults(Array.isArray(data?.leads) ? data.leads : []);
                setError(null);
            } catch (err) {
                if (cancelled) return;
                setError(err instanceof Error ? err.message : "Failed to load results");
                setResults([]);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        fetchLeads();
        return () => {
            cancelled = true;
        };
    }, [run?.id, run?.status, effectiveMode]);

    const handleDelete = async () => {
        if (!run?.id || !confirm("Delete all files for this run? This cannot be undone.")) return;

        try {
            const response = await fetch(`/api/runs/${run.id}`, { method: "DELETE", credentials: "include" });
            if (!response.ok) throw new Error("Failed to delete run");

            setResults([]);
            setError(null);
            alert("Run files deleted successfully. Refresh to start a new run.");
        } catch (err) {
            alert(err instanceof Error ? err.message : "Failed to delete run");
        }
    };

    if (!run) {
        return <Typography color="text.secondary">No results yet. Start a scraping run to see results here.</Typography>;
    }

    return (
        <Box>
            <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={1}
                alignItems={{ xs: "stretch", sm: "center" }}
                justifyContent="space-between"
                sx={{ mb: 2 }}
            >
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
                    <Chip size="small" variant="outlined" label={`Status: ${run.status}`} />
                    <Chip size="small" variant="outlined" label={`Queries: ${run.stats?.totalQueries ?? 0}`} />
                    <Chip size="small" variant="outlined" label={`Leads: ${run.stats?.totalLeads ?? 0}`} />
                </Stack>

                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" justifyContent={{ xs: "flex-start", sm: "flex-end" }}>
                    {effectiveMode === "download" && run.outputPaths?.csv && (
                        <Button component="a" href={run.outputPaths.csv} download variant="contained" startIcon={<DownloadIcon />}>
                            CSV
                        </Button>
                    )}
                    {effectiveMode === "download" && run.outputPaths?.json && (
                        <Button component="a" href={run.outputPaths.json} download variant="outlined" startIcon={<DownloadIcon />}>
                            JSON
                        </Button>
                    )}
                    <Button color="error" variant="outlined" startIcon={<DeleteIcon />} onClick={handleDelete}>
                        Delete run
                    </Button>
                </Stack>
            </Stack>

            {loading && (
                <Stack direction="row" spacing={1} alignItems="center" sx={{ color: "text.secondary", mb: 2 }}>
                    <CircularProgress size={18} />
                    <Typography variant="body2">Loading results…</Typography>
                </Stack>
            )}

            {error && (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {error}
                </Alert>
            )}

            {effectiveMode === "download" && run.status === "completed" && (
                <Alert severity="info" sx={{ mb: 2 }}>
                    Download-only mode: results are not rendered in the grid. Download the CSV/JSON above.
                </Alert>
            )}

            {effectiveMode === "cloud" && results.length > 0 && (
                <TableContainer component={Paper} variant="outlined" sx={{ backgroundColor: "rgba(255,255,255,0.03)" }}>
                    <Table size="small" stickyHeader>
                        <TableHead>
                            <TableRow>
                                <TableCell>Name</TableCell>
                                <TableCell>Phone</TableCell>
                                <TableCell>Email</TableCell>
                                <TableCell>Address</TableCell>
                                <TableCell>Website</TableCell>
                                <TableCell>City</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {results.map((result, idx) => (
                                <TableRow key={idx} hover>
                                    <TableCell sx={{ fontWeight: 650 }}>{result.businessName}</TableCell>
                                    <TableCell
                                        sx={{
                                            fontFamily:
                                                "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
                                        }}
                                    >
                                        {result.phone || "-"}
                                    </TableCell>
                                    <TableCell>{result.email || "-"}</TableCell>
                                    <TableCell>{result.address || "-"}</TableCell>
                                    <TableCell>
                                        {result.websiteUrl ? (
                                            <a href={result.websiteUrl} target="_blank" rel="noopener noreferrer">
                                                Link
                                            </a>
                                        ) : (
                                            "-"
                                        )}
                                    </TableCell>
                                    <TableCell>{result.city || "-"}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </TableContainer>
            )}

            {effectiveMode === "cloud" && results.length === 0 && !loading && run.status === "completed" && (
                <Typography color="text.secondary" sx={{ textAlign: "center", py: 3 }}>
                    No leads found in this run.
                </Typography>
            )}
        </Box>
    );
}
