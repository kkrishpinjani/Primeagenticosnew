'use client';

/**
 * The compact table used across the administration panels.
 *
 * Lifted out of `app/admin/page.tsx`, where the same `Cell`/`Table` pair was
 * defined inline, so the six Sprint 6 panels share one implementation instead
 * of four near-copies drifting apart.
 *
 * Plain `<table>` elements rather than MUI's Table components: these are dense
 * read-mostly grids, and the wrapper keeps horizontal overflow inside the card
 * so the page body never scrolls sideways on a narrow screen.
 */

import * as React from 'react';
import { Box } from '@mui/material';

export function HeadCell({
  children,
  align = 'left',
  width,
}: {
  children?: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  width?: number | string;
}) {
  return (
    <Box
      component="th"
      sx={(t) => ({
        textAlign: align,
        width,
        px: 2,
        py: 1.25,
        fontSize: '0.6875rem',
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
        whiteSpace: 'nowrap',
        color: t.vars.palette.text.disabled,
        borderBottom: 1,
        borderColor: t.vars.palette.divider,
      })}
    >
      {children}
    </Box>
  );
}

export function Cell({
  children,
  bold,
  align = 'left',
  nowrap,
}: {
  children?: React.ReactNode;
  bold?: boolean;
  align?: 'left' | 'right' | 'center';
  nowrap?: boolean;
}) {
  return (
    <Box
      component="td"
      sx={(t) => ({
        px: 2,
        py: 1.25,
        textAlign: align,
        fontSize: '0.8125rem',
        fontWeight: bold ? 650 : 400,
        whiteSpace: nowrap ? 'nowrap' : 'normal',
        verticalAlign: 'middle',
        borderBottom: 1,
        borderColor: t.vars.palette.divider,
      })}
    >
      {children}
    </Box>
  );
}

export function Row({
  children,
  selected,
}: {
  children: React.ReactNode;
  selected?: boolean;
}) {
  return (
    <Box
      component="tr"
      sx={(t) => ({
        transition: 'background-color 120ms ease',
        ...(selected && { bgcolor: `rgba(${t.vars.palette.primary.mainChannel} / 0.06)` }),
        '&:hover': { bgcolor: t.vars.palette.agentic.surfaceHover },
        '&:last-of-type td': { borderBottom: 0 },
      })}
    >
      {children}
    </Box>
  );
}

export default function AdminTable({
  head,
  children,
  minWidth = 720,
}: {
  /** A node rather than a string allows a select-all checkbox in the header. */
  head: React.ReactNode;
  children: React.ReactNode;
  minWidth?: number;
}) {
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', minWidth }}>
        <Box component="thead">
          <Box component="tr">{head}</Box>
        </Box>
        <Box component="tbody">{children}</Box>
      </Box>
    </Box>
  );
}
