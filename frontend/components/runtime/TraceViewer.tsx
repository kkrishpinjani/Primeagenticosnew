'use client';

import * as React from 'react';
import {
  Box,
  Chip,
  Collapse,
  Divider,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';

import { EmptyState } from '@/components/common/StateViews';
import {
  LEVEL_TONE,
  STATUS_TONE,
  formatClock,
  formatDuration,
} from '@/components/runtime/runtimeMeta';
import { MONO_STACK } from '@/theme/theme';
import type { RuntimeLog, TraceSpan } from '@/types/runtime';

interface SpanNode {
  span: TraceSpan;
  children: SpanNode[];
  depth: number;
}

/**
 * Build the span forest.
 *
 * A span whose parent is missing from the set is promoted to a root rather than
 * dropped — a partial trace should still render everything it has.
 */
function buildTree(spans: TraceSpan[]): SpanNode[] {
  const byId = new Map(spans.map((s) => [s.spanId, s]));
  const childrenOf = new Map<string, TraceSpan[]>();
  const roots: TraceSpan[] = [];

  for (const span of spans) {
    const parent = span.parentSpanId;
    if (parent && byId.has(parent)) {
      childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), span]);
    } else {
      roots.push(span);
    }
  }

  const walk = (span: TraceSpan, depth: number): SpanNode => ({
    span,
    depth,
    children: (childrenOf.get(span.spanId) ?? []).map((c) => walk(c, depth + 1)),
  });

  return roots.map((r) => walk(r, 0));
}

function flatten(nodes: SpanNode[], collapsed: Set<string>): SpanNode[] {
  const out: SpanNode[] = [];
  const visit = (node: SpanNode) => {
    out.push(node);
    if (!collapsed.has(node.span.spanId)) node.children.forEach(visit);
  };
  nodes.forEach(visit);
  return out;
}

export interface TraceViewerProps {
  spans: TraceSpan[];
  /** Optional; when supplied, the selected span shows the logs it produced. */
  logs?: RuntimeLog[];
}

/**
 * Waterfall view of a run's spans.
 *
 * Bars are positioned against the wall-clock window of the whole trace, so a
 * step that started late and ran long is visually obvious — which is the point
 * of a trace as opposed to a list of durations.
 */
export default function TraceViewer({ spans, logs = [] }: TraceViewerProps) {
  const [collapsed, setCollapsed] = React.useState<Set<string>>(new Set());
  const [selected, setSelected] = React.useState<string | null>(null);

  const tree = React.useMemo(() => buildTree(spans), [spans]);
  const rows = React.useMemo(() => flatten(tree, collapsed), [tree, collapsed]);

  const window = React.useMemo(() => {
    if (spans.length === 0) return { start: 0, span: 1 };
    const starts = spans.map((s) => new Date(s.startedAt).getTime());
    const ends = spans.map((s) =>
      s.completedAt ? new Date(s.completedAt).getTime() : new Date(s.startedAt).getTime(),
    );
    const start = Math.min(...starts);
    // Guard against a zero-width window when everything is sub-millisecond.
    return { start, span: Math.max(Math.max(...ends) - start, 1) };
  }, [spans]);

  if (spans.length === 0) {
    return (
      <EmptyState
        dense
        title="No trace recorded"
        description="Spans are written as nodes execute. Run this workflow to populate the trace."
      />
    );
  }

  const toggle = (spanId: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(spanId)) next.delete(spanId);
      else next.add(spanId);
      return next;
    });

  const selectedSpan = spans.find((s) => s.spanId === selected) ?? null;

  /**
   * Logs belonging to the selected span, matched on the node they name.
   * The executor writes `nodeId` into each log's details, and spans carry the
   * same id — so the join is exact rather than a timestamp guess.
   */
  const spanLogs = React.useMemo(() => {
    if (!selectedSpan?.nodeId) return [];
    return logs.filter((entry) => entry.details?.nodeId === selectedSpan.nodeId);
  }, [selectedSpan, logs]);

  return (
    <Stack spacing={1.5}>
      <Stack spacing={0.25}>
        {rows.map(({ span, children, depth }) => {
          const tone = STATUS_TONE[span.status] ?? 'default';
          const startedAt = new Date(span.startedAt).getTime();
          const offset = ((startedAt - window.start) / window.span) * 100;
          const width = Math.max((span.durationMs / window.span) * 100, 1.5);

          return (
            <Box
              key={span.spanId}
              onClick={() => setSelected(selected === span.spanId ? null : span.spanId)}
              sx={(t) => ({
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                px: 1,
                py: 0.6,
                borderRadius: 1.5,
                cursor: 'pointer',
                bgcolor:
                  selected === span.spanId ? t.vars.palette.action.selected : 'transparent',
                '&:hover': { bgcolor: t.vars.palette.action.hover },
              })}
            >
              {/* Label column, indented by depth */}
              <Stack
                direction="row"
                alignItems="center"
                spacing={0.5}
                sx={{ width: 240, flexShrink: 0, pl: depth * 2 }}
              >
                {children.length > 0 ? (
                  <IconButton
                    size="small"
                    sx={{ p: 0.15 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle(span.spanId);
                    }}
                  >
                    {collapsed.has(span.spanId) ? (
                      <ChevronRightIcon fontSize="small" />
                    ) : (
                      <ExpandMoreIcon fontSize="small" />
                    )}
                  </IconButton>
                ) : (
                  <Box sx={{ width: 22, flexShrink: 0 }} />
                )}
                <Tooltip title={span.operation}>
                  <Typography variant="caption" noWrap sx={{ fontWeight: 620 }}>
                    {span.operation}
                  </Typography>
                </Tooltip>
              </Stack>

              {/* Waterfall lane */}
              <Box sx={{ flex: 1, minWidth: 0, position: 'relative', height: 16 }}>
                <Box
                  sx={(t) => ({
                    position: 'absolute',
                    left: `${Math.min(offset, 98)}%`,
                    width: `${width}%`,
                    top: 4,
                    height: 8,
                    borderRadius: 4,
                    bgcolor:
                      tone === 'default'
                        ? t.vars.palette.grey[500]
                        : t.vars.palette[tone].main,
                  })}
                />
              </Box>

              <Typography
                variant="caption"
                sx={{ color: 'text.disabled', width: 62, textAlign: 'right', flexShrink: 0 }}
              >
                {formatDuration(span.durationMs)}
              </Typography>
              <Chip
                size="small"
                variant="outlined"
                color={tone === 'default' ? undefined : tone}
                label={span.component}
                sx={{ height: 18, fontSize: '0.65rem', flexShrink: 0 }}
              />
            </Box>
          );
        })}
      </Stack>

      {/* Span detail */}
      <Collapse in={Boolean(selectedSpan)}>
        {selectedSpan && (
          <Box
            sx={(t) => ({
              border: 1,
              borderColor: t.vars.palette.divider,
              borderRadius: 2,
              p: 1.75,
              bgcolor: t.vars.palette.agentic.surfaceHover,
            })}
          >
            <Stack spacing={0.75}>
              <Typography variant="subtitle2">{selectedSpan.operation}</Typography>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                <Chip size="small" variant="outlined" label={selectedSpan.status} />
                <Chip size="small" variant="outlined" label={selectedSpan.component} />
                {selectedSpan.nodeId && (
                  <Chip size="small" variant="outlined" label={`node ${selectedSpan.nodeId}`} />
                )}
                <Chip
                  size="small"
                  variant="outlined"
                  label={formatDuration(selectedSpan.durationMs)}
                />
              </Stack>
              {Object.keys(selectedSpan.metadata ?? {}).length > 0 && (
                <Box
                  component="pre"
                  sx={{
                    m: 0,
                    mt: 0.5,
                    fontFamily: MONO_STACK,
                    fontSize: '0.7rem',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    color: 'text.secondary',
                  }}
                >
                  {JSON.stringify(selectedSpan.metadata, null, 2)}
                </Box>
              )}
              {/* Logs this span produced */}
              {spanLogs.length > 0 && (
                <>
                  <Divider sx={{ my: 0.5 }} />
                  <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                    Logs from this step ({spanLogs.length})
                  </Typography>
                  <Stack spacing={0.25}>
                    {spanLogs.map((entry) => (
                      <Stack
                        key={entry.logId}
                        direction="row"
                        spacing={1}
                        sx={{ fontFamily: MONO_STACK, fontSize: '0.7rem' }}
                      >
                        <Box component="span" sx={{ color: 'text.disabled', flexShrink: 0 }}>
                          {formatClock(entry.timestamp)}
                        </Box>
                        <Chip
                          size="small"
                          variant="outlined"
                          color={LEVEL_TONE[entry.level]}
                          label={entry.level}
                          sx={{ height: 16, fontSize: '0.6rem', flexShrink: 0 }}
                        />
                        <Box component="span" sx={{ wordBreak: 'break-word' }}>
                          {entry.message}
                        </Box>
                      </Stack>
                    ))}
                  </Stack>
                </>
              )}

              <Typography variant="caption" sx={{ color: 'text.disabled', fontFamily: MONO_STACK }}>
                {selectedSpan.spanId}
              </Typography>
            </Stack>
          </Box>
        )}
      </Collapse>
    </Stack>
  );
}
