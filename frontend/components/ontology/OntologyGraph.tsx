'use client';

/**
 * Advanced Ontology — class graph. Classes are nodes, object properties are
 * labelled arrows and `subClassOf` links are dashed. Laid out with dagre and
 * drawn with React Flow (pan, zoom, fit, minimap), same approach as the DSPy
 * and CrewAI graphs.
 */

import * as React from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import dagre from 'dagre';
import { Box, Paper, Typography } from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';

import { EmptyState } from '@/components/common/StateViews';
import type { OntologyGraphData } from '@/types/ontology';

import '@xyflow/react/dist/style.css';

const NODE_WIDTH = 200;
const NODE_HEIGHT = 62;

interface ClassNodeData extends Record<string, unknown> {
  label: string;
  props: number;
  highlighted: boolean;
}

function ClassNode({ data, selected }: NodeProps) {
  const { label, props, highlighted } = data as ClassNodeData;
  return (
    <Paper
      variant="outlined"
      sx={(t) => ({
        width: NODE_WIDTH,
        px: 1.5,
        py: 1,
        borderLeft: 4,
        borderLeftColor: t.vars.palette.primary.main,
        bgcolor: t.vars.palette.background.paper,
        borderColor: selected ? t.vars.palette.primary.main : undefined,
        boxShadow:
          selected || highlighted
            ? `0 0 0 3px rgba(${t.vars.palette.primary.mainChannel} / 0.2)`
            : 'none',
      })}
    >
      <Handle type="target" position={Position.Left} style={{ opacity: 0 }} />
      <Typography variant="body2" fontWeight={700} noWrap>
        {label}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        {props} {props === 1 ? 'property' : 'properties'}
      </Typography>
      <Handle type="source" position={Position.Right} style={{ opacity: 0 }} />
    </Paper>
  );
}

const NODE_TYPES = { ontologyClass: ClassNode };

function layout(data: OntologyGraphData, selectedId: string | null) {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'LR', nodesep: 36, ranksep: 120 });
  g.setDefaultEdgeLabel(() => ({}));
  data.nodes.forEach((n) => g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT }));
  const ids = new Set(data.nodes.map((n) => n.id));
  const edges = data.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  edges.forEach((e) => g.setEdge(e.source, e.target));
  dagre.layout(g);

  const neighbours = new Set<string>();
  edges.forEach((e) => {
    if (e.source === selectedId) neighbours.add(e.target);
    if (e.target === selectedId) neighbours.add(e.source);
  });

  const nodes: Node[] = data.nodes.map((n) => {
    const { x, y } = g.node(n.id) ?? { x: 0, y: 0 };
    return {
      id: n.id,
      type: 'ontologyClass',
      position: { x: x - NODE_WIDTH / 2, y: y - NODE_HEIGHT / 2 },
      selected: n.id === selectedId,
      data: {
        label: n.label,
        props: n.dataProperties.length,
        highlighted: neighbours.has(n.id),
      } satisfies ClassNodeData,
    };
  });

  const flowEdges: Edge[] = edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    label: e.label,
    style: e.type === 'subclass' ? { strokeDasharray: '5 4' } : undefined,
    markerEnd: { type: MarkerType.ArrowClosed },
  }));
  return { nodes, edges: flowEdges };
}

export default function OntologyGraph({
  data,
  selectedId,
  onSelect,
}: {
  data: OntologyGraphData | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { nodes, edges } = React.useMemo(
    () => (data ? layout(data, selectedId) : { nodes: [], edges: [] }),
    [data, selectedId],
  );

  if (!data || data.nodes.length === 0) {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', height: '100%' }}>
        <EmptyState
          icon={AccountTreeIcon}
          title="No classes yet"
          description="This ontology has no classes to draw."
          dense
        />
      </Box>
    );
  }

  return (
    <ReactFlowProvider>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodeClick={(_, n) => onSelect(n.id)}
        onPaneClick={() => onSelect(null)}
        nodesConnectable={false}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.1}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={16} />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </ReactFlowProvider>
  );
}
