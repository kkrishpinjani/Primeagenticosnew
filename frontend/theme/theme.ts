'use client';

import { createTheme } from '@mui/material/styles';

/**
 * PrimeAgenticOS design system.
 *
 * Built on MUI's CSS-variable colour schemes rather than two separate theme
 * objects. That matters for SSR: with `cssVariables`, the same sx produces the
 * SAME Emotion class in both modes (it resolves to `var(--mui-palette-…)`), and
 * only the variable VALUES change under `html[data-theme="dark"]`. A persisted
 * dark preference therefore cannot desynchronise the server and client renders
 * — the mismatch that two-theme setups hit on every reload.
 *
 * Consequence for callers: never run `alpha()` over `theme.palette.*` (those are
 * `var()` strings at runtime). Use the pre-mixed `palette.agentic.*` tints, or
 * compose from a channel token: `rgba(${theme.vars.palette.primary.mainChannel} / 0.1)`.
 *
 * Surfaces are layered rather than shadowed — the enterprise-console look comes
 * from hairline borders and tonal elevation, with shadow reserved for genuinely
 * floating elements.
 */

export type ThemeMode = 'light' | 'dark';

interface AgenticPalette {
  running: string;
  pending: string;
  success: string;
  failed: string;
  idle: string;
  surfaceHover: string;
  hairline: string;
  /** Pre-mixed primary tints — safe under CSS variables. */
  primarySoft: string;
  primarySofter: string;
  glow: string;
}

declare module '@mui/material/styles' {
  interface Palette {
    agentic: AgenticPalette;
  }
  interface PaletteOptions {
    agentic?: AgenticPalette;
  }
  /** Tells MUI's types that CSS variables are on, so `theme.vars` is non-optional. */
  interface CssThemeVariables {
    enabled: true;
  }
}

const FONT_STACK = [
  'Inter',
  '-apple-system',
  'BlinkMacSystemFont',
  '"Segoe UI"',
  'Roboto',
  '"Helvetica Neue"',
  'Arial',
  'sans-serif',
].join(',');

export const MONO_STACK = [
  '"JetBrains Mono"',
  '"SF Mono"',
  'Menlo',
  'Consolas',
  'monospace',
].join(',');

export const HAIRLINE_LIGHT = '#E2E8F0';
export const HAIRLINE_DARK = 'rgba(148, 163, 184, 0.16)';

export const theme = createTheme({
  cssVariables: {
    // Matches the attribute InitColorSchemeScript writes onto <html>.
    colorSchemeSelector: 'data-theme',
  },

  colorSchemes: {
    light: {
      palette: {
        primary: { main: '#4F46E5', light: '#818CF8', dark: '#3730A3', contrastText: '#FFFFFF' },
        secondary: { main: '#7C3AED', light: '#A78BFA', dark: '#5B21B6', contrastText: '#FFFFFF' },
        success: { main: '#059669', light: '#34D399', dark: '#047857' },
        warning: { main: '#D97706', light: '#FBBF24', dark: '#B45309' },
        error: { main: '#DC2626', light: '#F87171', dark: '#B91C1C' },
        info: { main: '#0284C7', light: '#38BDF8', dark: '#0369A1' },
        background: { default: '#F7F8FC', paper: '#FFFFFF' },
        text: { primary: '#0F172A', secondary: '#64748B', disabled: '#94A3B8' },
        divider: HAIRLINE_LIGHT,
        agentic: {
          running: '#4F46E5',
          pending: '#D97706',
          success: '#059669',
          failed: '#DC2626',
          idle: '#94A3B8',
          surfaceHover: '#F1F5F9',
          hairline: HAIRLINE_LIGHT,
          primarySoft: 'rgba(79, 70, 229, 0.10)',
          primarySofter: 'rgba(79, 70, 229, 0.05)',
          glow: 'rgba(79, 70, 229, 0.28)',
        },
      },
    },

    dark: {
      palette: {
        primary: { main: '#818CF8', light: '#A5B4FC', dark: '#6366F1', contrastText: '#0B1020' },
        secondary: { main: '#A78BFA', light: '#C4B5FD', dark: '#8B5CF6', contrastText: '#0B1020' },
        success: { main: '#34D399', light: '#6EE7B7', dark: '#10B981' },
        warning: { main: '#FBBF24', light: '#FCD34D', dark: '#F59E0B' },
        error: { main: '#F87171', light: '#FCA5A5', dark: '#EF4444' },
        info: { main: '#38BDF8', light: '#7DD3FC', dark: '#0EA5E9' },
        background: { default: '#080B16', paper: '#0F1424' },
        text: { primary: '#F1F5F9', secondary: '#94A3B8', disabled: '#64748B' },
        divider: HAIRLINE_DARK,
        agentic: {
          running: '#818CF8',
          pending: '#FBBF24',
          success: '#34D399',
          failed: '#F87171',
          idle: '#64748B',
          surfaceHover: '#161C30',
          hairline: HAIRLINE_DARK,
          primarySoft: 'rgba(129, 140, 248, 0.14)',
          primarySofter: 'rgba(129, 140, 248, 0.07)',
          glow: 'rgba(129, 140, 248, 0.32)',
        },
      },
    },
  },

  shape: { borderRadius: 12 },
  spacing: 8,

  typography: {
    fontFamily: FONT_STACK,
    h1: { fontSize: '2.5rem', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.15 },
    h2: { fontSize: '2rem', fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.2 },
    h3: { fontSize: '1.625rem', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.25 },
    h4: { fontSize: '1.375rem', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.3 },
    h5: { fontSize: '1.125rem', fontWeight: 650, letterSpacing: '-0.015em' },
    h6: { fontSize: '1rem', fontWeight: 650, letterSpacing: '-0.01em' },
    subtitle1: { fontSize: '0.9375rem', fontWeight: 600 },
    subtitle2: { fontSize: '0.8125rem', fontWeight: 600, letterSpacing: '0.01em' },
    body1: { fontSize: '0.9375rem', lineHeight: 1.6 },
    body2: { fontSize: '0.8125rem', lineHeight: 1.6 },
    caption: { fontSize: '0.75rem', letterSpacing: '0.01em' },
    overline: {
      fontSize: '0.6875rem',
      fontWeight: 700,
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
    },
    button: { textTransform: 'none', fontWeight: 600, letterSpacing: '-0.005em' },
  },

  components: {
    MuiCssBaseline: {
      styleOverrides: {
        '*, *::before, *::after': { boxSizing: 'border-box' },
        html: { WebkitFontSmoothing: 'antialiased', MozOsxFontSmoothing: 'grayscale' },
        body: { scrollbarGutter: 'stable' },
        '::selection': { background: 'rgba(99,102,241,0.24)' },
        '*::-webkit-scrollbar': { width: 10, height: 10 },
        '*::-webkit-scrollbar-track': { background: 'transparent' },
        '*::-webkit-scrollbar-thumb': {
          background: 'rgba(100,116,139,0.26)',
          borderRadius: 8,
          border: '2px solid transparent',
          backgroundClip: 'content-box',
        },
        '*::-webkit-scrollbar-thumb:hover': { background: 'rgba(100,116,139,0.44)' },
        '@media (prefers-reduced-motion: reduce)': {
          '*': {
            animationDuration: '0.01ms !important',
            transitionDuration: '0.01ms !important',
          },
        },
      },
    },

    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'none' },
        outlined: ({ theme }) => ({ border: `1px solid ${theme.vars.palette.divider}` }),
      },
    },

    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: ({ theme }) => ({
          border: `1px solid ${theme.vars.palette.divider}`,
          borderRadius: 16,
          boxShadow: '0 1px 2px rgba(15,23,42,0.04), 0 1px 3px rgba(15,23,42,0.03)',
          transition:
            'box-shadow .22s cubic-bezier(.4,0,.2,1), border-color .22s, transform .22s',
          ...theme.applyStyles('dark', { boxShadow: '0 1px 2px rgba(0,0,0,0.5)' }),
        }),
      },
    },

    MuiCardContent: {
      styleOverrides: { root: { padding: 20, '&:last-child': { paddingBottom: 20 } } },
    },

    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 10,
          paddingInline: 16,
          paddingBlock: 8,
          transition: 'background-color .18s, box-shadow .18s, transform .12s',
          '&:active': { transform: 'scale(0.985)' },
        },
        sizeLarge: { paddingBlock: 11, fontSize: '0.9375rem' },
        containedPrimary: ({ theme }) => ({
          '&:hover': { boxShadow: `0 6px 18px ${theme.vars.palette.agentic.glow}` },
        }),
      },
    },

    MuiIconButton: {
      styleOverrides: { root: { borderRadius: 10, transition: 'background-color .18s, color .18s' } },
    },

    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 600, borderRadius: 8, height: 24, fontSize: '0.75rem' },
        label: { paddingInline: 9 },
        sizeSmall: { height: 21, fontSize: '0.6875rem' },
      },
    },

    MuiTextField: { defaultProps: { size: 'small' } },

    MuiOutlinedInput: {
      styleOverrides: {
        root: ({ theme }) => ({
          borderRadius: 10,
          transition: 'box-shadow .18s, border-color .18s',
          '&.Mui-focused': {
            boxShadow: `0 0 0 3px ${theme.vars.palette.agentic.primarySoft}`,
          },
        }),
        notchedOutline: ({ theme }) => ({ borderColor: theme.vars.palette.divider }),
      },
    },

    MuiTooltip: {
      defaultProps: { arrow: true },
      styleOverrides: {
        tooltip: ({ theme }) => ({
          borderRadius: 8,
          fontSize: '0.75rem',
          fontWeight: 500,
          padding: '6px 10px',
          background: '#0F172A',
          ...theme.applyStyles('dark', { background: '#1E293B' }),
        }),
        arrow: ({ theme }) => ({
          color: '#0F172A',
          ...theme.applyStyles('dark', { color: '#1E293B' }),
        }),
      },
    },

    MuiListItemButton: {
      styleOverrides: { root: { borderRadius: 10, transition: 'background-color .16s, color .16s' } },
    },
    MuiListItemIcon: { styleOverrides: { root: { minWidth: 36 } } },

    MuiAppBar: {
      defaultProps: { elevation: 0, color: 'inherit' },
      styleOverrides: {
        root: ({ theme }) => ({
          backgroundImage: 'none',
          borderBottom: `1px solid ${theme.vars.palette.divider}`,
          backdropFilter: 'blur(12px)',
        }),
      },
    },

    MuiDrawer: {
      styleOverrides: {
        paper: ({ theme }) => ({
          backgroundImage: 'none',
          borderColor: theme.vars.palette.divider,
        }),
      },
    },

    MuiSkeleton: {
      defaultProps: { animation: 'wave' },
      styleOverrides: { root: { borderRadius: 8 } },
    },
    MuiLinearProgress: { styleOverrides: { root: { borderRadius: 999, height: 6 } } },
    MuiTab: {
      styleOverrides: {
        root: { textTransform: 'none', fontWeight: 600, minHeight: 44, fontSize: '0.875rem' },
      },
    },
    MuiAlert: { styleOverrides: { root: { borderRadius: 12, fontSize: '0.875rem' } } },

    MuiMenu: {
      styleOverrides: {
        paper: ({ theme }) => ({
          borderRadius: 12,
          border: `1px solid ${theme.vars.palette.divider}`,
          boxShadow: '0 12px 28px rgba(15,23,42,0.10)',
          marginTop: 6,
          ...theme.applyStyles('dark', { boxShadow: '0 12px 32px rgba(0,0,0,0.6)' }),
        }),
      },
    },
    MuiMenuItem: {
      styleOverrides: { root: { borderRadius: 8, marginInline: 6, fontSize: '0.875rem' } },
    },
  },
});

export default theme;
