'use client';

/**
 * Embedded n8n Workflow Automation Studio — workflow inspector & run console
 * (Sprint 21).
 *
 * This is deliberately not a reimplementation of n8n's own drag-and-drop
 * node editor (authoring nodes happens in n8n itself, via "Edit in n8n
 * Console" — same precedent `DifyStudio.tsx` set for not reproducing Dify's
 * builder UI). What AgenticOS owns natively: a real, read-only visual graph
 * of the workflow's actual nodes and connections (laid out with dagre, same
 * approach as `components/observability/SpanGraph.tsx`), and a genuine run
 * console that posts to the platform's own governed execution endpoint.
 */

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
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  Paper,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HubIcon from '@mui/icons-material/Hub';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import ScheduleIcon from '@mui/icons-material/Schedule';
import WebhookIcon from '@mui/icons-material/Webhook';

import { EmptyState } from '@/components/common/StateViews';
import type { N8nExecutionResult, N8nExecuteWorkflowPayload, N8nNode, N8nWorkflow, N8nWorkflowConnection } from '@/types/n8n';

import '@xyflow/react/dist/style.css';

interface N8nStudioProps {
  workflow: N8nWorkflow | null;
  executing?: boolean;
  lastResult: N8nExecutionResult | null;
  consoleUrl: string;
  onExecute: (payload: N8nExecuteWorkflowPayload) => Promise<N8nExecutionResult>;
  onClearResult: () => void;
}

type StudioTab = 'graph' | 'run' | 'result';

const NODE_WIDTH = 200;
const NODE_HEIGHT = 64;

function layout(nodes: N8nNode[], connections: N8nWorkflowConnection[]): { flowNodes: Node[]; flowEdges: Edge[] } {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: 'LR', nodesep: 28, ranksep: 64 });
  graph.setDefaultEdgeLabel(() => ({}));

  nodes.forEach((n) => graph.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT }));
  connections.forEach((c) => {
    if (graph.hasNode(c.sourceNode) && graph.hasNode(c.targetNode)) graph.setEdge(c.sourceNode, c.targetNode);
  });
  dagre.layout(graph);

  const flowNodes: Node[] = nodes.map((n) => {
    const { x, y } = graph.node(n.id) ?? { x: 0, y: 0 };
    return { id: n.id, type: 'n8nNode', position: { x: x - NODE_WIDTH / 2, y: y - NODE_HEIGHT / 2 }, data: { node: n }, draggable: true };
  });

  const flowEdges: Edge[] = connections
    .filter((c) => nodes.some((n) => n.id === c.sourceNode) && nodes.some((n) => n.id === c.targetNode))
    .map((c, i) => ({ id: `${c.sourceNode}-${c.targetNode}-${i}`, source: c.sourceNode, target: c.targetNode, markerEnd: { type: MarkerType.ArrowClosed } }));

  return { flowNodes, flowEdges };
}

function WorkflowGraphNode({ data }: NodeProps) {
  const node = (data as { node: N8nNode }).node;
  const theme = useTheme();
  const isTrigger = node.type.toLowerCase().includes('trigger') || node.type.toLowerCase().includes('webhook');
  const accent = node.disabled ? theme.palette.text.disabled : isTrigger ? theme.palette.success.main : theme.palette.primary.main;

  return (
    <Tooltip title={node.type} placement="top">
      <Paper variant="outlined" sx={{ width: NODE_WIDTH, px: 1.5, py: 1, borderLeft: 4, borderLeftColor: accent, bgcolor: 'background.paper', opacity: node.disabled ? 0.55 : 1 }}>
        <Handle type="target" position={Position.Left} style={{ opacity: 0 }} />
        <Typography variant="body2" fontWeight={700} noWrap>
          {node.name}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
          {node.type.replace('n8n-nodes-base.', '')}
        </Typography>
        <Handle type="source" position={Position.Right} style={{ opacity: 0 }} />
      </Paper>
    </Tooltip>
  );
}

const NODE_TYPES = { n8nNode: WorkflowGraphNode };

function formatDuration(ms?: number | null): string {
  if (!ms) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

export default function N8nStudio({ workflow, executing = false, lastResult, consoleUrl, onExecute, onClearResult }: N8nStudioProps) {
  const theme = useTheme();
  const [tab, setTab] = React.useState<StudioTab>('graph');
  const [inputJson, setInputJson] = React.useState('{}');
  const [inputError, setInputError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setInputJson('{}');
    setInputError(null);
    onClearResult();
    setTab('graph');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflow?.id]);

  if (!workflow) {
    return (
      <Card>
        <CardContent>
          <EmptyState icon={AccountTreeIcon} title="Select a Workflow" description="Choose a workflow from the Workflows tab to inspect and run it here." />
        </CardContent>
      </Card>
    );
  }

  const { flowNodes, flowEdges } = layout(workflow.nodes, workflow.connections);
  const canRun = workflow.active && workflow.trigger?.type === 'webhook' && Boolean(workflow.trigger.webhookPath);

  const run = async () => {
    let input: Record<string, unknown>;
    try {
      input = inputJson.trim() ? JSON.parse(inputJson) : {};
      setInputError(null);
    } catch {
      setInputError('Input must be valid JSON.');
      return;
    }
    await onExecute({ workflowId: workflow.id, input });
    setTab('result');
  };

  const copyOutput = async () => {
    if (!lastResult) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(lastResult.output ?? {}, null, 2));
    } catch {
      // Clipboard may be unavailable in restricted browser contexts.
    }
  };

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box sx={(t) => ({ width: 44, height: 44, borderRadius: 2, display: 'grid', placeItems: 'center', color: t.vars.palette.primary.main, bgcolor: `rgba(${t.vars.palette.primary.mainChannel} / 0.12)` })}>
                <AccountTreeIcon />
              </Box>
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    {workflow.name}
                  </Typography>
                  <Chip size="small" label={workflow.active ? 'Active' : 'Inactive'} color={workflow.active ? 'success' : 'default'} />
                </Stack>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  n8n Studio · Embedded in AgenticOS
                </Typography>
              </Box>
            </Stack>
            <Stack direction="row" spacing={1}>
              <Chip icon={<HubIcon />} label="Real n8n Runtime" color="success" variant="outlined" />
              <Button
                size="small"
                variant="outlined"
                endIcon={<OpenInNewIcon />}
                component="a"
                href={`${consoleUrl}/workflow/${workflow.id}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Edit in n8n Console
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab value="graph" label="Graph" icon={<AccountTreeIcon fontSize="small" />} iconPosition="start" />
          <Tab value="run" label="Run" icon={<PlayArrowIcon fontSize="small" />} iconPosition="start" />
          <Tab value="result" label="Runtime Result" icon={<CheckCircleIcon fontSize="small" />} iconPosition="start" />
        </Tabs>
        <Divider />
        <CardContent>
          {tab === 'graph' &&
            (flowNodes.length === 0 ? (
              <EmptyState icon={AccountTreeIcon} title="No nodes yet" description="This workflow has no nodes. Add some in the n8n console." dense />
            ) : (
              <Box sx={{ height: 420, borderRadius: 2, overflow: 'hidden', border: 1, borderColor: 'divider' }}>
                <ReactFlowProvider>
                  <ReactFlow
                    nodes={flowNodes}
                    edges={flowEdges}
                    nodeTypes={NODE_TYPES}
                    colorMode={theme.palette.mode}
                    fitView
                    fitViewOptions={{ padding: 0.3 }}
                    proOptions={{ hideAttribution: true }}
                    nodesConnectable={false}
                    nodesDraggable
                    elementsSelectable
                  >
                    <Background />
                    <Controls showInteractive={false} />
                  </ReactFlow>
                </ReactFlowProvider>
              </Box>
            ))}

          {tab === 'run' && (
            <Stack spacing={2}>
              {workflow.trigger ? (
                <Alert severity={canRun ? 'info' : 'warning'} icon={workflow.trigger.type === 'webhook' ? <WebhookIcon fontSize="small" /> : <ScheduleIcon fontSize="small" />} variant="outlined">
                  {canRun
                    ? `This workflow runs through its real Webhook trigger (${workflow.trigger.webhookPath}). Provide the payload it expects as JSON.`
                    : `This workflow cannot be run from AgenticOS — it needs to be Active with a Webhook trigger. Its current trigger is "${workflow.trigger.type}". Configure it in the n8n console.`}
                </Alert>
              ) : (
                <Alert severity="warning" variant="outlined">
                  This workflow has no trigger node — it cannot be run from AgenticOS. Add a Webhook trigger in the n8n console.
                </Alert>
              )}
              <TextField
                label="Input (JSON)"
                multiline
                minRows={6}
                fullWidth
                value={inputJson}
                onChange={(e) => setInputJson(e.target.value)}
                error={Boolean(inputError)}
                helperText={inputError || "Sent as the webhook's JSON body."}
                sx={{ fontFamily: 'monospace' }}
                disabled={!canRun}
              />
              <Button variant="contained" startIcon={<PlayArrowIcon />} disabled={!canRun || executing} onClick={() => void run()} sx={{ alignSelf: 'flex-start' }}>
                {executing ? 'Running…' : 'Run Workflow'}
              </Button>
            </Stack>
          )}

          {tab === 'result' &&
            (executing ? (
              <Skeleton variant="rounded" height={200} />
            ) : !lastResult ? (
              <EmptyState icon={PlayArrowIcon} title="No runtime result yet" description="Run the workflow to inspect its response here." />
            ) : (
              <Stack spacing={2}>
                {!lastResult.accepted && <Alert severity="error">{lastResult.error}</Alert>}
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Stack direction="row" spacing={1} alignItems="center">
                    {lastResult.accepted ? <CheckCircleIcon color="success" /> : <ErrorOutlineIcon color="error" />}
                    <Typography variant="h6" sx={{ fontWeight: 700 }}>
                      Runtime Result
                    </Typography>
                  </Stack>
                  <Chip size="small" label={lastResult.status} color={lastResult.accepted ? 'success' : 'error'} />
                </Stack>
                <Divider />
                <Box component="pre" sx={{ p: 2, m: 0, borderRadius: 1, bgcolor: 'action.hover', overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'monospace', fontSize: 13, minHeight: 120, maxHeight: 480 }}>
                  {JSON.stringify(lastResult.output ?? {}, null, 2)}
                </Box>
                <Stack direction="row" spacing={1}>
                  <Button variant="outlined" startIcon={<ContentCopyIcon />} onClick={() => void copyOutput()}>
                    Copy Result
                  </Button>
                  <Button variant="outlined" startIcon={<DeleteOutlineIcon />} onClick={onClearResult}>
                    Clear
                  </Button>
                </Stack>
                <Alert severity="info" variant="outlined">
                  n8n's webhook response is shown above. Full execution status, duration and node-level detail appear in the Executions tab once
                  n8n finishes recording the run.
                </Alert>
              </Stack>
            ))}
        </CardContent>
      </Card>

      <Grid container spacing={1.5}>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Nodes
          </Typography>
          <Typography variant="body1" sx={{ fontWeight: 700 }}>
            {workflow.nodes.length}
          </Typography>
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Connections
          </Typography>
          <Typography variant="body1" sx={{ fontWeight: 700 }}>
            {workflow.connections.length}
          </Typography>
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Executions
          </Typography>
          <Typography variant="body1" sx={{ fontWeight: 700 }}>
            {workflow.executionCount}
          </Typography>
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Avg Runtime
          </Typography>
          <Typography variant="body1" sx={{ fontWeight: 700 }}>
            {formatDuration(workflow.averageExecutionTimeMs)}
          </Typography>
        </Grid>
      </Grid>
    </Stack>
  );
}
