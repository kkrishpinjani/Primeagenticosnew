'use client';

/**
 * CrewAI pillar — crew topology graph (Sprint 22).
 *
 * A real, read-only graph of one crew's actual composition (laid out with
 * dagre, same approach as `N8nStudio.tsx`/`SpanGraph.tsx`) — not a
 * reimplementation of any builder UI. Edges are derived deterministically
 * from the crew's real `executionOrder`, matching exactly what
 * `dynamic_crew.py`/`crewai_engine.py` actually do at run time:
 *   sequential   — brief flows member to member in position order
 *   hierarchical — the manager delegates to every member independently
 *   parallel     — every member receives the brief at once
 */

import * as React from 'react';
import { Background, Controls, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, type Edge, type Node, type NodeProps } from '@xyflow/react';
import dagre from 'dagre';
import { Box, Paper, Tooltip, Typography, useTheme } from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import type { Crew } from '@/types/agent';

import '@xyflow/react/dist/style.css';

const NODE_WIDTH = 180;
const NODE_HEIGHT = 58;

type NodeKind = 'brief' | 'manager' | 'member';

function layout(crew: Crew): { flowNodes: Node[]; flowEdges: Edge[] } {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: 'LR', nodesep: 24, ranksep: 72 });
  graph.setDefaultEdgeLabel(() => ({}));

  const nodeSpecs: { id: string; label: string; sub: string; kind: NodeKind }[] = [
    { id: 'brief', label: 'Brief', sub: 'Run-time objective', kind: 'brief' },
  ];
  const edgeSpecs: { source: string; target: string }[] = [];

  if (crew.executionOrder === 'hierarchical') {
    nodeSpecs.push({ id: 'manager', label: crew.managerName ?? 'Manager', sub: 'Delegates to every member', kind: 'manager' });
    edgeSpecs.push({ source: 'brief', target: 'manager' });
    for (const member of crew.members) {
      nodeSpecs.push({ id: member.agentId, label: member.name, sub: member.role, kind: 'member' });
      edgeSpecs.push({ source: 'manager', target: member.agentId });
    }
  } else if (crew.executionOrder === 'parallel') {
    for (const member of crew.members) {
      nodeSpecs.push({ id: member.agentId, label: member.name, sub: member.role, kind: 'member' });
      edgeSpecs.push({ source: 'brief', target: member.agentId });
    }
  } else {
    let previous = 'brief';
    for (const member of crew.members) {
      nodeSpecs.push({ id: member.agentId, label: member.name, sub: member.role, kind: 'member' });
      edgeSpecs.push({ source: previous, target: member.agentId });
      previous = member.agentId;
    }
  }

  nodeSpecs.forEach((n) => graph.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT }));
  edgeSpecs.forEach((e) => graph.setEdge(e.source, e.target));
  dagre.layout(graph);

  const flowNodes: Node[] = nodeSpecs.map((n) => {
    const { x, y } = graph.node(n.id) ?? { x: 0, y: 0 };
    return { id: n.id, type: 'crewNode', position: { x: x - NODE_WIDTH / 2, y: y - NODE_HEIGHT / 2 }, data: { label: n.label, sub: n.sub, kind: n.kind }, draggable: true };
  });

  const flowEdges: Edge[] = edgeSpecs.map((e, i) => ({
    id: `${e.source}-${e.target}-${i}`,
    source: e.source,
    target: e.target,
    markerEnd: { type: MarkerType.ArrowClosed },
  }));

  return { flowNodes, flowEdges };
}

function CrewGraphNode({ data }: NodeProps) {
  const { label, sub, kind } = data as { label: string; sub: string; kind: NodeKind };
  const theme = useTheme();
  const accent = kind === 'brief' ? theme.palette.secondary.main : kind === 'manager' ? theme.palette.warning.main : theme.palette.primary.main;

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

const NODE_TYPES = { crewNode: CrewGraphNode };

export default function CrewAiTopology({ crew }: { crew: Crew | null }) {
  const { flowNodes, flowEdges } = React.useMemo(() => (crew ? layout(crew) : { flowNodes: [], flowEdges: [] }), [crew]);

  if (!crew || crew.members.length === 0) {
    return (
      <Box sx={{ py: 4 }}>
        <EmptyState icon={AccountTreeIcon} title="No topology to show" description="Add members to this crew to see how the brief flows between them." dense />
      </Box>
    );
  }

  return (
    <Box
      sx={{
        height: 340,
        borderRadius: 2,
        overflow: 'hidden',
        border: 1,
        borderColor: 'divider',
        // React Flow's own stylesheet hardcodes a light-mode look for its
        // control chrome — it has no idea this app can be in dark mode —
        // so the zoom/fit-view panel needs its own theme-aware override.
        '& .react-flow__controls': {
          boxShadow: 'none',
          border: 1,
          borderColor: 'divider',
          borderRadius: 1,
          overflow: 'hidden',
        },
        '& .react-flow__controls-button': {
          bgcolor: 'background.paper',
          borderBottom: 1,
          borderColor: 'divider',
          color: 'text.primary',
          '&:hover': { bgcolor: 'action.hover' },
          '& svg': { fill: 'currentColor' },
        },
      }}
    >
      <ReactFlowProvider>
        <ReactFlow nodes={flowNodes} edges={flowEdges} nodeTypes={NODE_TYPES} fitView fitViewOptions={{ padding: 0.3 }} proOptions={{ hideAttribution: true }}>
          <Background gap={16} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </ReactFlowProvider>
    </Box>
  );
}
