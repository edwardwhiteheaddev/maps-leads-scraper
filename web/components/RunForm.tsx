"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import Grid from "@mui/material/Grid";
import Slider from "@mui/material/Slider";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import type { RunConfig, StorageMode } from "../types";

export function RunForm({
    onStart,
    defaultStorageMode = "cloud",
}: {
    onStart: (cfg: RunConfig) => Promise<void>;
    defaultStorageMode?: StorageMode;
}) {
    const [queries, setQueries] = useState("Consultants in Johannesburg\nDentists in Johannesburg");
    const [maxPlaces, setMaxPlaces] = useState(5);
    const [headless, setHeadless] = useState(false);
    const [delay, setDelay] = useState(900);
    const [requireMobile, setRequireMobile] = useState(false);
    const [mobileRegex, setMobileRegex] = useState("(\\+?\\d[\\d\\s\\-\\(\\)]{7,})");
    const [matchRegex, setMatchRegex] = useState("(?:\\+?27|0)[\\s\\-\\(\\)]*(?:6\\d|7[1-9]|8[1-4])(?:[\\s\\-\\(\\)]*\\d){7}");
    const [notMatchRegex, setNotMatchRegex] = useState("");
    const [asciiRatio, setAsciiRatio] = useState(0.9);
    const [outputBase, setOutputBase] = useState("results");
    const [country, setCountry] = useState("South Africa");
    const [trace, setTrace] = useState(true);
    const [timeoutSeconds, setTimeoutSeconds] = useState(20 * 60);
    const [storageMode, setStorageMode] = useState<StorageMode>(defaultStorageMode);
    const [busy, setBusy] = useState(false);

    const handleSubmit = async () => {
        setBusy(true);
        try {
            const cfg: RunConfig = {
                queries: queries
                    .split(/\r?\n/)
                    .map((q) => q.trim())
                    .filter(Boolean),
                max_places_per_query: Math.min(100, Math.max(1, maxPlaces)),
                headless,
                delay_ms_between_places: delay,
                require_mobile_like_number: requireMobile,
                mobile_regex: mobileRegex || undefined,
                phone_must_match_regex: matchRegex || undefined,
                phone_must_not_match_regex: notMatchRegex || undefined,
                min_ascii_ratio: asciiRatio,
                output_base_name: outputBase,
                dynamic_country: country,
                enable_trace: trace,
                timeout_seconds: timeoutSeconds,
                storage_mode: storageMode,
            };
            cfg.queries = cfg.queries.slice(0, 100);
            await onStart(cfg);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Stack spacing={2}>
            <TextField
                label="Queries (one per line)"
                value={queries}
                onChange={(e) => setQueries(e.target.value)}
                multiline
                minRows={5}
            />

            <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                    <TextField
                        label="Max places / query"
                        type="number"
                        value={String(maxPlaces)}
                        onChange={(e) => setMaxPlaces(Number(e.target.value))}
                        inputProps={{ min: 1, max: 100 }}
                    />
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                    <TextField
                        label="Delay (ms)"
                        type="number"
                        value={String(delay)}
                        onChange={(e) => setDelay(Number(e.target.value))}
                        inputProps={{ min: 0 }}
                    />
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                    <TextField label="Output base name" value={outputBase} onChange={(e) => setOutputBase(e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 6 }}>
                    <TextField label="Country" value={country} onChange={(e) => setCountry(e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 6 }}>
                    <TextField
                        label="Timeout (seconds)"
                        type="number"
                        value={String(timeoutSeconds)}
                        onChange={(e) => setTimeoutSeconds(Number(e.target.value))}
                        inputProps={{ min: 30 }}
                    />
                </Grid>
            </Grid>

            <Divider sx={{ opacity: 0.35 }} />

            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                Phone filtering
            </Typography>

            <Grid container spacing={2}>
                <Grid size={{ xs: 12, md: 4 }}>
                    <TextField
                        label="Mobile regex"
                        value={mobileRegex}
                        onChange={(e) => setMobileRegex(e.target.value)}
                        multiline
                        minRows={2}
                    />
                </Grid>
                <Grid size={{ xs: 12, md: 4 }}>
                    <TextField
                        label="Must match regex"
                        value={matchRegex}
                        onChange={(e) => setMatchRegex(e.target.value)}
                        multiline
                        minRows={2}
                    />
                </Grid>
                <Grid size={{ xs: 12, md: 4 }}>
                    <TextField
                        label="Must NOT match regex"
                        value={notMatchRegex}
                        onChange={(e) => setNotMatchRegex(e.target.value)}
                        multiline
                        minRows={2}
                    />
                </Grid>
            </Grid>

            <Box sx={{ px: 1 }}>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                    Min ASCII ratio: {asciiRatio.toFixed(2)}
                </Typography>
                <Slider
                    value={asciiRatio}
                    min={0.1}
                    max={1}
                    step={0.05}
                    onChange={(_, v) => setAsciiRatio(Array.isArray(v) ? v[0] : (v as number))}
                    valueLabelDisplay="auto"
                    valueLabelFormat={(v) => v.toFixed(2)}
                />
            </Box>

            <Stack direction="row" spacing={2} flexWrap="wrap">
                <FormControlLabel control={<Checkbox checked={headless} onChange={(e) => setHeadless(e.target.checked)} />} label="Headless" />
                <FormControlLabel
                    control={<Checkbox checked={requireMobile} onChange={(e) => setRequireMobile(e.target.checked)} />}
                    label="Require mobile-like"
                />
                <FormControlLabel
                    control={<Checkbox checked={storageMode === "cloud"} onChange={(e) => setStorageMode(e.target.checked ? "cloud" : "download")} />}
                    label="Store in cloud (CRM enabled)"
                />
                <FormControlLabel control={<Checkbox checked={trace} onChange={(e) => setTrace(e.target.checked)} />} label="Enable tracing" />
            </Stack>

            <Button
                variant="contained"
                onClick={handleSubmit}
                disabled={busy}
                startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
                sx={{ alignSelf: "flex-start" }}
            >
                Start run
            </Button>
        </Stack>
    );
}
