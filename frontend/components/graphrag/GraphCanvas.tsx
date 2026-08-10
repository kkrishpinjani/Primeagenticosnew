'use client';

import * as React from 'react';
import { Box, Typography } from '@mui/material';

import type { GraphEdge, GraphNode } from '@/types/knowledge';

/**
 * Force-directed knowledge graph, drawn as inline SVG.
 *
 * A small deterministic simulation (repulsion + spring + centring) runs for a
 * fixed number of ticks on the client. Deterministic seeding matters: the same
 * graph must lay out the same way each render, or nodes jump around whenever
 * React re-renders.
 */

const WIDTH = 1000;
const HEIGHT = 620;
const TICKS = 320;

interface Positioned extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  degree: number;
}

/** Integer LCG — reproducible across renders and engines. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function layout(nodes: GraphNode[], edges: GraphEdge[]): Positioned[] {
  const rand = seeded(20260808);
  const index = new Map(nodes.map((n, i) => [n.id, i]));

  const degree = new Map<string, number>();
  edges.forEach((e) => {
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  });

  // Start on a circle so the simulation begins from a spread state.
  const points: Positioned[] = nodes.map((n, i) => {
    const angle = (i / Math.max(nodes.length, 1)) * Math.PI * 2;
    const radius = 180 + rand() * 90;
    return {
      ...n,
      x: WIDTH / 2 + Math.cos(angle) * radius,
      y: HEIGHT / 2 + Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
      degree: degree.get(n.id) ?? 0,
    };
  });

  const links = edges
    .map((e) => ({ s: index.get(e.source), t: index.get(e.target) }))
    .filter((l): l is { s: number; t: number } => l.s !== undefined && l.t !== undefined);

  const REPULSION = 9000;
  const SPRING = 0.012;
  const REST = 150;
  const DAMPING = 0.82;

  for (let tick = 0; tick < TICKS; tick += 1) {
    // Repulsion between every pair — fine at this node count.
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const dx = points[j].x - points[i].x;
        const dy = points[j].y - points[i].y;
        const distSq = Math.max(dx * dx + dy * dy, 40);
        const force = REPULSION / distSq;
        const dist = Math.sqrt(distSq);
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        points[i].vx -= fx;
        points[i].vy -= fy;
        points[j].vx += fx;
        points[j].vy += fy;
      }
    }

    // Springs along edges.
    links.forEach(({ s, t }) => {
      const dx = points[t].x - points[s].x;
      const dy = points[t].y - points[s].y;
      const dist = Math.max(Math.hypot(dx, dy), 1);
      const force = (dist - REST) * SPRING;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      points[s].vx += fx;
      points[s].vy += fy;
      points[t].vx -= fx;
      points[t].vy -= fy;
    });

    // Gentle pull to centre, then integrate.
    points.forEach((p) => {
      p.vx += (WIDTH / 2 - p.x) * 0.0016;
      p.vy += (HEIGHT / 2 - p.y) * 0.0016;
      p.vx *= DAMPING;
      p.vy *= DAMPING;
      p.x = Math.min(Math.max(p.x + p.vx, 60), WIDTH - 60);
      p.y = Math.min(Math.max(p.y + p.vy, 50), HEIGHT - 50);
    });
  }

  return points;
}

/**
 * Label colours. Assigned in fixed order from a validated categorical set —
 * never cycled or generated, so a label keeps its colour as the graph changes.
 */
const LABEL_COLORS = [
  '#4F46E5', '#EB6834', '#1BAF7A', '#EDA100',
  '#E87BA4', '#008300', '#7C3AED', '#0284C7',
];

export function colorForLabel(label: string, order: string[]): string {
  const i = order.indexOf(label);
  return i >= 0 && i < LABEL_COLORS.length ? LABEL_COLORS[i] : '#94A3B8';
}

export default function GraphCanvas({
  nodes,
  edges,
  labelOrder,
  selectedId,
  onSelect,
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  labelOrder: string[];
  selectedId: string | null;
  onSelect: (node: GraphNode) => void;
}) {
  const positioned = React.useMemo(() => layout(nodes, edges), [nodes, edges]);
  const byId = React.useMemo(
    () => new Map(positioned.map((p) => [p.id, p])),
    [positioned],
  );

  const [hovered, setHovered] = React.useState<string | null>(null);

  if (nodes.length === 0) {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', height: '100%', px: 3 }}>
        <Typography variant="body2" sx={{ color: 'text.disabled', textAlign: 'center' }}>
          No nodes returned. Try a different label filter or widen the limit.
        </Typography>
      </Box>
    );
  }

  const neighbourIds = new Set<string>();
  if (selectedId || hovered) {
    const focus = selectedId ?? hovered;
    edges.forEach((e) => {
      if (e.source === focus) neighbourIds.add(e.target);
      if (e.target === focus) neighbourIds.add(e.source);
    });
  }
  const focus = selectedId ?? hovered;

  return (
    <Box
      component="svg"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      sx={{ width: '100%', height: '100%', display: 'block' }}
    >
      <defs>
        <marker
          id="graph-arrow"
          viewBox="0 0 10 10"
          refX="22"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" opacity="0.45" />
        </marker>
      </defs>

      {/* Edges */}
      {edges.map((edge) => {
        const a = byId.get(edge.source);
        const b = byId.get(edge.target);
        if (!a || !b) return null;
        const active = focus === edge.source || focus === edge.target;
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;

        return (
          <g key={edge.id} style={{ color: 'currentColor' }}>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="currentColor"
              strokeOpacity={active ? 0.75 : focus ? 0.12 : 0.28}
              strokeWidth={active ? 2 : 1.4}
              markerEnd="url(#graph-arrow)"
            />
            {active && (
              <text
                x={midX}
                y={midY - 5}
                textAnchor="middle"
                fontSize="10"
                fill="currentColor"
                opacity={0.8}
              >
                {edge.type}
              </text>
            )}
          </g>
        );
      })}

      {/* Nodes */}
      {positioned.map((node) => {
        const primary = node.labels[0] ?? 'Node';
        const fill = colorForLabel(primary, labelOrder);
        const isFocus = focus === node.id;
        const related = neighbourIds.has(node.id);
        const dimmed = Boolean(focus) && !isFocus && !related;
        const radius = 15 + Math.min(node.degree, 6) * 2;

        return (
          <g
            key={node.id}
            transform={`translate(${node.x}, ${node.y})`}
            onClick={() => onSelect(node)}
            onMouseEnter={() => setHovered(node.id)}
            onMouseLeave={() => setHovered(null)}
            style={{ cursor: 'pointer', opacity: dimmed ? 0.22 : 1, transition: 'opacity .2s' }}
          >
            {isFocus && (
              <circle r={radius + 7} fill={fill} opacity={0.18} />
            )}
            <circle
              r={radius}
              fill={fill}
              stroke="currentColor"
              strokeWidth={isFocus ? 3 : 1.5}
              strokeOpacity={isFocus ? 0.9 : 0.25}
            />
            {node.owned && (
              // Marks nodes this platform created, vs pre-existing graph data.
              <circle r={4} cx={radius - 3} cy={-radius + 3} fill="#fff" stroke={fill} strokeWidth={2} />
            )}
            <text
              y={radius + 14}
              textAnchor="middle"
              fontSize="11"
              fontWeight={isFocus ? 700 : 500}
              fill="currentColor"
            >
              {node.title.length > 22 ? `${node.title.slice(0, 22)}…` : node.title}
            </text>
            <text
              y={radius + 26}
              textAnchor="middle"
              fontSize="9"
              fill="currentColor"
              opacity={0.55}
            >
              {primary}
            </text>
          </g>
        );
      })}
    </Box>
  );
}
