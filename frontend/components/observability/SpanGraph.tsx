'use client';

import * as React from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import dagre from 'dagre';
import { Box, Paper, Stack, Tooltip, Typography, useTheme } from '@mui/material';

import { formatDuration, SPAN_TYPE_ICON, TRACE_STATUS_TONE } from '@/components/observability/observabilityMeta';
import type { Span } from '@/types/observability';

import '@xyflow/react/dist/style.css';

const NODE_WIDTH = 220;
const NODE_HEIGHT = 72;

/**
 * Lays spans out left-to-right by real parent/child relationships
 * (`Span.parentSpanId`). No span currently recorded by the executor sets a
 * parent (see `workflow_executor.py`'s `start_span` call), so every trace
 * today is a flat list — in that case we chain spans in their given order
 * instead of leaving them as disconnected nodes, which is the correct
 * fallback for what the data actually is right now while staying correct if
 * a future span does carry real parentage.
 */
function layout(spans: Span[]): { nodes: Node[]; edges: Edge[] } {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: 'LR', nodesep: 32, ranksep: 72 });
  graph.setDefaultEdgeLabel(() => ({}));

  const bySpanId = new Map(spans.map((s) => [s.spanId, s]));
  const edgeList: { id: string; source: string; target: string }[] = [];

  spans.forEach((span) => graph.setNode(span.spanId, { width: NODE_WIDTH, height: NODE_HEIGHT }));

  spans.forEach((span, index) => {
    const hasRealParent = span.parentSpanId && bySpanId.has(span.parentSpanId);
    if (hasRealParent) {
      edgeList.push({ id: `${span.parentSpanId}-${span.spanId}`, source: span.parentSpanId!, target: span.spanId });
    } else if (index > 0) {
      const prev = spans[index - 1];
      edgeList.push({ id: `${prev.spanId}-${span.spanId}`, source: prev.spanId, target: span.spanId });
    }
  });

  edgeList.forEach((e) => graph.setEdge(e.source, e.target));
  dagre.layout(graph);

  const nodes: Node[] = spans.map((span) => {
    const { x, y } = graph.node(span.spanId);
    return {
      id: span.spanId,
      type: 'span',
      position: { x: x - NODE_WIDTH / 2, y: y - NODE_HEIGHT / 2 },
      data: { span },
      draggable: true,
    };
  });

  const edges: Edge[] = edgeList.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    markerEnd: { type: MarkerType.ArrowClosed },
  }));

  return { nodes, edges };
}

function SpanNode({ data }: NodeProps) {
  const span = (data as { span: Span }).span;
  const Icon = SPAN_TYPE_ICON[span.type];
  const theme = useTheme();
  const tone = TRACE_STATUS_TONE[span.status];
  const accent = tone === 'default' ? theme.palette.divider : theme.palette[tone].main;

  return (
    <Tooltip
      title={`${span.type} · ${span.provider ?? 'no provider'} · ${span.model ?? 'no model'}`}
      placement="top"
    >
      <Paper
        variant="outlined"
        sx={{
          width: NODE_WIDTH,
          px: 1.5,
          py: 1,
          borderLeft: 4,
          borderLeftColor: accent,
          bgcolor: 'background.paper',
        }}
      >
        <Handle type="target" position={Position.Left} style={{ opacity: 0 }} />
        <Stack direction="row" spacing={1} alignItems="center">
          <Icon sx={{ fontSize: 18, color: 'text.secondary', flexShrink: 0 }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" fontWeight={700} noWrap>
              {span.name}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
              {span.type} · {formatDuration(span.durationMs)}
            </Typography>
          </Box>
        </Stack>
        <Handle type="source" position={Position.Right} style={{ opacity: 0 }} />
      </Paper>
    </Tooltip>
  );
}

const NODE_TYPES = { span: SpanNode };

export default function SpanGraph({ spans, height = 420 }: { spans: Span[]; height?: number }) {
  const theme = useTheme();
  const { nodes, edges } = React.useMemo(() => layout(spans), [spans]);

  return (
    <Box
      sx={{
        height,
        borderRadius: 2,
        overflow: 'hidden',
        border: 1,
        borderColor: 'divider',
      }}
    >
      <ReactFlowProvider>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          colorMode={theme.palette.mode}
          fitView
          fitViewOptions={{ padding: 0.3 }}
          proOptions={{ hideAttribution: true }}
          nodesConnectable={false}
          elementsSelectable
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </ReactFlowProvider>
    </Box>
  );
}
