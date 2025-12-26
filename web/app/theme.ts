'use client';

import { alpha, createTheme } from '@mui/material/styles';

const theme = createTheme({
    palette: {
        mode: 'dark',
        primary: { main: '#60a5fa' },
        secondary: { main: '#a78bfa' },
        error: { main: '#f87171' },
        background: {
            default: '#070a12',
            paper: alpha('#0b1220', 0.72),
        },
    },
    shape: { borderRadius: 16 },
    typography: {
        fontFamily:
            "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, 'Apple Color Emoji', 'Segoe UI Emoji'",
        h4: { fontWeight: 750, letterSpacing: '-0.02em' },
        h6: { fontWeight: 750, letterSpacing: '-0.01em' },
    },
    components: {
        MuiCssBaseline: {
            styleOverrides: {
                body: {
                    minHeight: '100vh',
                    background:
                        'radial-gradient(900px 500px at 15% 10%, rgba(99, 102, 241, 0.35) 0%, rgba(99, 102, 241, 0) 60%),\n' +
                        'radial-gradient(900px 500px at 85% 15%, rgba(56, 189, 248, 0.25) 0%, rgba(56, 189, 248, 0) 55%),\n' +
                        'radial-gradient(700px 420px at 55% 90%, rgba(168, 85, 247, 0.18) 0%, rgba(168, 85, 247, 0) 60%),\n' +
                        'linear-gradient(180deg, #070a12 0%, #0b1220 40%, #111b33 100%)',
                },
                a: {
                    color: 'inherit',
                },
            },
        },
        MuiPaper: {
            styleOverrides: {
                root: {
                    backgroundImage: 'none',
                    border: `1px solid ${alpha('#ffffff', 0.1)}`,
                    backdropFilter: 'blur(10px)',
                    boxShadow: '0 18px 50px rgba(0,0,0,0.45)',
                },
            },
        },
        MuiAppBar: {
            styleOverrides: {
                root: {
                    backgroundImage: 'none',
                    backgroundColor: alpha('#070a12', 0.55),
                    borderBottom: `1px solid ${alpha('#ffffff', 0.08)}`,
                },
            },
        },
        MuiButton: {
            defaultProps: {
                disableElevation: true,
            },
            styleOverrides: {
                root: {
                    textTransform: 'none',
                    borderRadius: 12,
                    fontWeight: 650,
                },
            },
        },
        MuiOutlinedInput: {
            styleOverrides: {
                root: {
                    backgroundColor: alpha('#ffffff', 0.035),
                    borderRadius: 14,
                    transition: 'box-shadow 120ms ease, border-color 120ms ease',
                    '& .MuiOutlinedInput-notchedOutline': {
                        borderColor: alpha('#ffffff', 0.16),
                    },
                    '&:hover .MuiOutlinedInput-notchedOutline': {
                        borderColor: alpha('#ffffff', 0.26),
                    },
                    '&.Mui-focused': {
                        boxShadow: `0 0 0 4px ${alpha('#60a5fa', 0.18)}`,
                    },
                    '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                        borderColor: alpha('#60a5fa', 0.7),
                    },
                },
                input: {
                    paddingTop: 10,
                    paddingBottom: 10,
                },
            },
        },
        MuiInputLabel: {
            styleOverrides: {
                root: {
                    color: alpha('#ffffff', 0.72),
                    '&.Mui-focused': {
                        color: alpha('#60a5fa', 0.95),
                    },
                },
            },
        },
        MuiTextField: {
            defaultProps: {
                variant: 'outlined',
                size: 'small',
            },
        },
        MuiChip: {
            styleOverrides: {
                root: {
                    borderRadius: 999,
                    backgroundColor: alpha('#ffffff', 0.03),
                    borderColor: alpha('#ffffff', 0.14),
                },
            },
        },
        MuiTableCell: {
            styleOverrides: {
                head: {
                    backgroundColor: alpha('#070a12', 0.55),
                    color: alpha('#ffffff', 0.92),
                    fontWeight: 700,
                    borderBottomColor: alpha('#ffffff', 0.12),
                },
                body: {
                    borderBottomColor: alpha('#ffffff', 0.08),
                },
            },
        },
    },
});

export default theme;
