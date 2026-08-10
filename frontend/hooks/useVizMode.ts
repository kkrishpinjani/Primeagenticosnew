'use client';

import * as React from 'react';
import { useColorScheme } from '@mui/material/styles';

import type { ThemeMode } from '@/theme/theme';

/**
 * Resolved colour-scheme for code that needs a real JS colour value rather than
 * a CSS variable — charts, canvases, anything drawing outside the sx system.
 *
 * `useColorScheme` intentionally reports nothing until mounted (there is no
 * scheme on the server), so this returns 'light' plus `mounted: false` first.
 * Chart callers should hold a skeleton until `mounted` is true, otherwise the
 * SVG paints light colours for a frame before correcting.
 */
export function useVizMode(): { mode: ThemeMode; mounted: boolean } {
  const { mode, systemMode } = useColorScheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => setMounted(true), []);

  const resolved: ThemeMode = mode === 'system' ? (systemMode ?? 'light') : (mode ?? 'light');

  return { mode: mounted ? resolved : 'light', mounted };
}
