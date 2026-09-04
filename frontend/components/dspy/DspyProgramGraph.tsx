'use client';

/**
 * DSPy pillar — program architecture graph (Sprint 23).
 *
 * A real, read-only graph of one program's actual composition — Signature →
 * Module → Output, with the LM and (if the program has been compiled) the
 * optimizer feeding into the module — laid out with dagre, same approach as
 * `CrewAiTopology.tsx`. Deliberately not a workflow-builder graph (see the
 * DSPy pillar's brief on not copying n8n's canvas): nodes are derived, not
 * author-placed, because a DSPy program's structure is Program → Signature →
 * Module → Optimizer → Evaluation, not an arbitrary node graph.
 */

import * as React from 'react';
import { Background, Controls, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, type Edge, type Node, type NodeProps } from '@xyflow/react';
import dagre from 'dagre';
import { Box, Paper, Tooltip, Typography, useTheme } from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import type { DspyProgram } from '@/types/dspy';

import '@xyflow/react/dist/style.css';

const NODE_WIDTH = 190;
const NODE_HEIGHT = 64;

type NodeKind = 'io' | 'signature' | 'module' | 'lm' | 'optimizer';

function layout(program: DspyProgram): { flowNodes: Node[]; flowEdges: Edge[] } {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: 'LR', nodesep: 28, ranksep: 80 });
  graph.setDefaultEdgeLabel(() => ({}));

  const nodeSpecs: { id: string; label: string; sub: string; kind: NodeKind }[] = [
    { id: 'inputs', label: 'Inputs', sub: program.signature.inputFields.map((f) => f.name).join(', ') || '—', kind: 'io' },
    { id: 'signature', label: program.signature.name || 'Signature', sub: program.signature.instructions ? `${program.signature.instructions.slice(0, 40)}${program.signature.instructions.length > 40 ? '…' : ''}` : 'No instructions', kind: 'signature' },
    { id: 'module', label: program.moduleType, sub: 'DSPy module', kind: 'module' },
    { id: 'lm', label: program.llmModel, sub: `temp ${program.temperature.toFixed(1)}`, kind: 'lm' },
    { id: 'outputs', label: 'Outputs', sub: program.signature.outputFields.map((f) => f.name).join(', ') || '—', kind: 'io' },
  ];
  const edgeSpecs: { source: string; target: string; label?: string; dashed?: boolean }[] = [
    { source: 'inputs', target: 'signature' },
    { source: 'signature', target: 'module' },
    { source: 'lm', target: 'module', dashed: true },
    { source: 'module', target: 'outputs' },
  ];

  if (program.compiledOptimizer) {
    nodeSpecs.push({ id: 'optimizer', label: program.compiledOptimizer, sub: program.bestScore != null ? `best score ${program.bestScore.toFixed(0)}` : 'Compiled', kind: 'optimizer' });
    edgeSpecs.push({ source: 'optimizer', target: 'module', label: 'compiled', dashed: true });
  }

  nodeSpecs.forEach((n) => graph.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT }));
  edgeSpecs.forEach((e) => graph.setEdge(e.source, e.target));
  dagre.layout(graph);

  const flowNodes: Node[] = nodeSpecs.map((n) => {
    const { x, y } = graph.node(n.id) ?? { x: 0, y: 0 };
    return { id: n.id, type: 'dspyNode', position: { x: x - NODE_WIDTH / 2, y: y - NODE_HEIGHT / 2 }, data: { label: n.label, sub: n.sub, kind: n.kind }, draggable: true };
  });

  const flowEdges: Edge[] = edgeSpecs.map((e, i) => ({
    id: `${e.source}-${e.target}-${i}`,
    source: e.source,
    target: e.target,
    label: e.label,
    animated: e.dashed,
    style: e.dashed ? { strokeDasharray: '4 4' } : undefined,
    markerEnd: { type: MarkerType.ArrowClosed },
  }));

  return { flowNodes, flowEdges };
}

function DspyGraphNode({ data }: NodeProps) {
  const { label, sub, kind } = data as { label: string; sub: string; kind: NodeKind };
  const theme = useTheme();
  const accent = {
    io: theme.palette.text.secondary,
    signature: theme.palette.secondary.main,
    module: theme.palette.primary.main,
    lm: theme.palette.info.main,
    optimizer: theme.palette.warning.main,
  }[kind];

  return (
    <Tooltip title={sub} placement="top">
      <Paper variant="outlined" sx={{ width: NODE_WIDTH, px: 1.5, py: 1, borderLeft: 4, borderLeftColor: accent, bgcolor: 'background.paper' }}>
        <Handle type="target" position={Position.Left} style={{ opacity: 0 }} />
        <Typography variant="body2" fontWeight={700} noWrap>
          {label}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
          {sub}
        </Typography>
        <Handle type="source" position={Position.Right} style={{ opacity: 0 }} />
      </Paper>
    </Tooltip>
  );
}

const NODE_TYPES = { dspyNode: DspyGraphNode };

export default function DspyProgramGraph({ program }: { program: DspyProgram | null }) {
  const { flowNodes, flowEdges } = React.useMemo(() => (program ? layout(program) : { flowNodes: [], flowEdges: [] }), [program]);

  if (!program) {
    return (
      <Box sx={{ py: 4 }}>
        <EmptyState icon={AccountTreeIcon} title="No program selected" description="Select or create a program to see its architecture." dense />
      </Box>
    );
  }

  return (
    <Box sx={{ height: 300, borderRadius: 2, overflow: 'hidden', border: 1, borderColor: 'divider' }}>
      <ReactFlowProvider>
        <ReactFlow nodes={flowNodes} edges={flowEdges} nodeTypes={NODE_TYPES} fitView fitViewOptions={{ padding: 0.3 }} proOptions={{ hideAttribution: true }}>
          <Background gap={16} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </ReactFlowProvider>
    </Box>
  );
}
