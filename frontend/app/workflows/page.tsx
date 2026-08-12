'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import HistoryIcon from '@mui/icons-material/History';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SaveIcon from '@mui/icons-material/SaveOutlined';
import SearchIcon from '@mui/icons-material/Search';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useSnackbar } from 'notistack';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import PageHeader from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import AgenticNode from '@/components/workflows/AgenticNode';
import ExecutionHistory from '@/components/workflows/ExecutionHistory';
import NodeInspector from '@/components/workflows/NodeInspector';
import NodePalette from '@/components/workflows/NodePalette';
import RunTimeline from '@/components/workflows/RunTimeline';
import WorkflowCard from '@/components/workflows/WorkflowCard';
import WorkflowForm from '@/components/workflows/WorkflowForm';
import { NODE_META } from '@/components/workflows/nodeMeta';
import { useVizMode } from '@/hooks/useVizMode';
import { agentApi, crewApi, llmApi, toolApi } from '@/services/runtimeApi';
import { workflowApi } from '@/services/orchestrationApi';
import type { Agent, Crew, EngineOption, ToolSummary } from '@/types/agent';
import type {
  GraphNode,
  NodeKind,
  Workflow,
  WorkflowFormData,
  WorkflowRun,
} from '@/types/workflow';

const nodeTypes = { agenticNode: AgenticNode };

function StudioContent() {
  const { enqueueSnackbar } = useSnackbar();
  const { mode } = useVizMode();
  const { fitView } = useReactFlow();

  const [workflows, setWorkflows] = React.useState<Workflow[]>([]);
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [crews, setCrews] = React.useState<Crew[]>([]);
  const [tools, setTools] = React.useState<ToolSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);

  const [run, setRun] = React.useState<WorkflowRun | null>(null);
  const [running, setRunning] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [input, setInput] = React.useState('');
  const [deleting, setDeleting] = React.useState<Workflow | null>(null);
  const [workflowEngines, setWorkflowEngines] = React.useState<EngineOption[]>([]);

  const [tab, setTab] = React.useState<'browse' | 'design'>('browse');
  const [search, setSearch] = React.useState('');
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Workflow | null>(null);
  const [runningId, setRunningId] = React.useState<string | null>(null);

  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [history, setHistory] = React.useState<WorkflowRun[]>([]);
  const [historyLoading, setHistoryLoading] = React.useState(false);
  const [busyRunId, setBusyRunId] = React.useState<string | null>(null);

  const selected = workflows.find((w) => w.workflowId === selectedId) ?? null;

  React.useEffect(() => {
    llmApi
      .workflowEngines()
      .then((r) => setWorkflowEngines(r.engines))
      .catch(() => setWorkflowEngines([]));
  }, []);

  const switchWorkflowEngine = async (wf: Workflow, engine: string) => {
    if (wf.engine === engine) return;
    try {
      await workflowApi.update(wf.workflowId, {
        name: wf.name,
        description: wf.description,
        trigger: wf.trigger,
        status: wf.status,
        engine: engine as Workflow['engine'],
        nodes: wf.nodes,
        edges: wf.edges,
      });
      enqueueSnackbar(
        engine === 'langgraph'
          ? 'Now executing as a real LangGraph StateGraph'
          : 'Switched back to the native runtime',
        { variant: 'success' },
      );
      setRun(null);
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not switch engine', {
        variant: 'error',
      });
    }
  };

  /** Human-readable name for a node's bound entity. */
  const refLabel = React.useCallback(
    (kind: NodeKind, ref?: string | null): string | undefined => {
      if (!ref) return undefined;
      if (kind === 'agent') return agents.find((a) => a.agentId === ref)?.name ?? ref;
      if (kind === 'crew') return crews.find((c) => c.crewId === ref)?.name ?? ref;
      if (kind === 'tool') return tools.find((t) => t.toolId === ref)?.name ?? ref;
      return ref;
    },
    [agents, crews, tools],
  );

  const loadGraph = React.useCallback(
    (wf: Workflow, currentRun: WorkflowRun | null = null) => {
      const stateByNode = new Map(
        (currentRun?.steps ?? []).map((s) => [
          s.nodeId,
          s.status === 'ok'
            ? 'ok'
            : s.status === 'error'
              ? 'error'
              : s.status === 'waiting'
                ? 'waiting'
                : 'idle',
        ]),
      );

      setNodes(
        wf.nodes.map((n) => ({
          id: n.id,
          type: 'agenticNode',
          position: n.position,
          data: {
            ...n.data,
            refLabel: refLabel(n.data.kind, n.data.ref),
            runState: stateByNode.get(n.id) ?? 'idle',
          },
        })) as Node[],
      );
      setEdges(
        wf.edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label ?? undefined,
          animated: true,
        })) as Edge[],
      );
      setDirty(false);
    },
    [refLabel, setNodes, setEdges],
  );

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [wfs, a, c, t] = await Promise.all([
        workflowApi.list(),
        agentApi.list(),
        crewApi.list(),
        toolApi.list(),
      ]);
      setWorkflows(wfs);
      setAgents(a);
      setCrews(c);
      setTools(t);
      setSelectedId((prev) => prev ?? wfs[0]?.workflowId ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workflows');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Load the canvas whenever the selected workflow changes.
  React.useEffect(() => {
    if (selected) {
      loadGraph(selected, null);
      setRun(null);
      setSelectedNodeId(null);
    }
  }, [selectedId, workflows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // The canvas is remounted per workflow (see `key` on <ReactFlow>) so its
  // `fitView` prop runs against measured nodes. This extra pass covers the
  // flex panels settling their widths a frame later, which would otherwise
  // leave a wide graph clipped off the left edge.
  React.useEffect(() => {
    if (nodes.length === 0) return;
    const id = setTimeout(() => fitView({ padding: 0.18, duration: 250 }), 260);
    return () => clearTimeout(id);
  }, [selectedId, nodes.length, fitView]);

  const graphNodes: GraphNode[] = React.useMemo(
    () =>
      nodes.map((n) => ({
        id: n.id,
        type: 'agenticNode',
        position: n.position,
        data: {
          kind: (n.data as { kind: NodeKind }).kind,
          label: (n.data as { label: string }).label,
          ref: (n.data as { ref?: string | null }).ref ?? null,
          description: (n.data as { description?: string }).description ?? '',
        },
      })),
    [nodes],
  );

  const selectedNode = graphNodes.find((n) => n.id === selectedNodeId) ?? null;

  const onConnect = React.useCallback(
    (connection: Connection) => {
      setEdges((eds) => addEdge({ ...connection, animated: true }, eds));
      setDirty(true);
    },
    [setEdges],
  );

  const addNode = (kind: NodeKind) => {
    const id = `n${Date.now().toString(36)}`;
    const meta = NODE_META[kind];
    setNodes((prev) => [
      ...prev,
      {
        id,
        type: 'agenticNode',
        // Drop new blocks in a free column to the right of what exists.
        position: { x: 80 + prev.length * 40, y: 320 + (prev.length % 3) * 40 },
        data: { kind, label: meta.label, ref: null, description: '', runState: 'idle' },
      } as Node,
    ]);
    setSelectedNodeId(id);
    setDirty(true);
  };

  const patchNode = (nodeId: string, patch: Partial<GraphNode['data']>) => {
    setNodes((prev) =>
      prev.map((n) => {
        if (n.id !== nodeId) return n;
        const data = { ...(n.data as Record<string, unknown>), ...patch };
        const kind = (data.kind ?? 'notification') as NodeKind;
        return { ...n, data: { ...data, refLabel: refLabel(kind, data.ref as string) } };
      }),
    );
    setDirty(true);
  };

  const removeNode = (nodeId: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
    setSelectedNodeId(null);
    setDirty(true);
  };

  const save = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await workflowApi.update(selected.workflowId, {
        name: selected.name,
        description: selected.description,
        trigger: selected.trigger,
        status: selected.status,
        engine: selected.engine,
        nodes: graphNodes,
        edges: edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          label: typeof e.label === 'string' ? e.label : null,
          animated: true,
        })),
      });
      enqueueSnackbar('Workflow saved', { variant: 'success' });
      setDirty(false);
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Save failed', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const execute = async () => {
    if (!selected) return;
    setRunning(true);
    setRun(null);
    try {
      const result = await workflowApi.execute(selected.workflowId, input.trim());
      setRun(result);
      loadGraph(selected, result);
      enqueueSnackbar(
        result.status === 'AwaitingApproval'
          ? 'Paused — waiting for approval'
          : result.status === 'Completed'
            ? 'Workflow completed'
            : `Workflow ${result.status.toLowerCase()}`,
        {
          variant:
            result.status === 'Completed'
              ? 'success'
              : result.status === 'AwaitingApproval'
                ? 'warning'
                : 'error',
        },
      );
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Run failed', { variant: 'error' });
    } finally {
      setRunning(false);
    }
  };

  const filteredWorkflows = React.useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return workflows;
    return workflows.filter(
      (w) =>
        w.name.toLowerCase().includes(keyword) ||
        w.description.toLowerCase().includes(keyword) ||
        w.status.toLowerCase().includes(keyword) ||
        w.trigger.toLowerCase().includes(keyword),
    );
  }, [workflows, search]);

  /** Create and edit both go through the metadata form. */
  const submitForm = async (data: WorkflowFormData) => {
    try {
      if (editing) {
        await workflowApi.update(editing.workflowId, data);
        enqueueSnackbar('Workflow updated', { variant: 'success' });
        await load();
      } else {
        const created = await workflowApi.create({
          ...data,
          // Every new workflow starts with a trigger so the canvas is runnable.
          nodes: [
            {
              id: 'n1',
              type: 'agenticNode',
              position: { x: 60, y: 140 },
              data: {
                kind: 'trigger',
                label: `${data.trigger} trigger`,
                ref: data.trigger,
                description: '',
              },
            },
          ],
          edges: [],
        });
        enqueueSnackbar('Workflow created', { variant: 'success' });
        await load();
        setSelectedId(created.workflowId);
        setTab('design');
      }
      setFormOpen(false);
      setEditing(null);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Save failed', { variant: 'error' });
    }
  };

  const runFromCard = async (workflowId: string) => {
    setRunningId(workflowId);
    try {
      const result = await workflowApi.execute(workflowId, '');
      enqueueSnackbar(
        result.status === 'AwaitingApproval'
          ? 'Paused — waiting for approval'
          : `Workflow ${result.status.toLowerCase()}`,
        {
          variant:
            result.status === 'Completed'
              ? 'success'
              : result.status === 'AwaitingApproval'
                ? 'warning'
                : 'error',
        },
      );
      // Surface the result on the canvas the reviewer is most likely to open next.
      setSelectedId(workflowId);
      setRun(result);
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Run failed', { variant: 'error' });
    } finally {
      setRunningId(null);
    }
  };

  const loadHistory = React.useCallback(async (workflowId?: string) => {
    setHistoryLoading(true);
    try {
      setHistory(await workflowApi.runs(workflowId));
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not load run history', {
        variant: 'error',
      });
    } finally {
      setHistoryLoading(false);
    }
    // enqueueSnackbar is stable in notistack; excluded to keep this callback stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openHistory = (workflowId?: string) => {
    setHistoryOpen(true);
    void loadHistory(workflowId);
  };

  /** Pause / resume / cancel share the same busy-state and refresh handling. */
  const controlRun = async (
    runId: string,
    action: 'pause' | 'resume' | 'cancel',
  ) => {
    setBusyRunId(runId);
    try {
      const updated =
        action === 'pause'
          ? await workflowApi.pause(runId)
          : action === 'resume'
            ? await workflowApi.resume(runId)
            : await workflowApi.cancel(runId);

      enqueueSnackbar(`Run ${updated.status.toLowerCase()}`, {
        variant:
          updated.status === 'Completed'
            ? 'success'
            : updated.status === 'Failed'
              ? 'error'
              : 'warning',
      });

      // Keep the canvas in step when the controlled run is the one on screen.
      if (run?.runId === runId) setRun(updated);
      await Promise.all([loadHistory(selectedId ?? undefined), load()]);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : `Could not ${action} the run`, {
        variant: 'error',
      });
    } finally {
      setBusyRunId(null);
    }
  };

  const cloneWorkflow = async (workflowId: string) => {
    const source = workflows.find((w) => w.workflowId === workflowId);
    if (!source) return;
    try {
      const created = await workflowApi.create({
        name: `${source.name} (copy)`,
        description: source.description,
        trigger: source.trigger,
        status: 'Draft',
        engine: source.engine,
        nodes: source.nodes,
        edges: source.edges,
      });
      enqueueSnackbar(`Cloned as "${created.name}"`, { variant: 'success' });
      await load();
      setSelectedId(created.workflowId);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Clone failed', { variant: 'error' });
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await workflowApi.remove(deleting.workflowId);
      enqueueSnackbar(`${deleting.name} deleted`, { variant: 'success' });
      if (selectedId === deleting.workflowId) setSelectedId(null);
      setDeleting(null);
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', { variant: 'error' });
    }
  };

  if (error) {
    return (
      <Card>
        <CardContent>
          <ErrorState description={error} onRetry={load} />
        </CardContent>
      </Card>
    );
  }

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title="Workflow Studio"
        subtitle="Compose agents, crews, tools and approval gates into an executable pipeline"
        actions={
          <Stack direction="row" spacing={1.5}>
            <Button
              variant="outlined"
              startIcon={<HistoryIcon />}
              onClick={() => openHistory(tab === 'design' ? selectedId ?? undefined : undefined)}
            >
              History
            </Button>
            <Button
              variant="outlined"
              startIcon={<AddIcon />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              New workflow
            </Button>
            {tab === 'design' && (
              <Button
                startIcon={<SaveIcon />}
                onClick={save}
                disabled={!selected || saving || !dirty}
              >
                {dirty ? 'Save changes' : 'Saved'}
              </Button>
            )}
          </Stack>
        }
      />

      {!loading && workflows.length > 0 && (
        <Card>
          <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 1 }}>
            <Tab value="browse" label={`Browse (${workflows.length})`} />
            <Tab value="design" label="Design canvas" />
          </Tabs>
        </Card>
      )}

      {loading ? (
        <Skeleton variant="rounded" height={640} />
      ) : workflows.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              title="No workflows yet"
              description="Create a workflow to start orchestrating agents and approvals."
              action={{
                label: 'New workflow',
                onClick: () => {
                  setEditing(null);
                  setFormOpen(true);
                },
              }}
            />
          </CardContent>
        </Card>
      ) : tab === 'browse' ? (
        <>
          <TextField
            fullWidth
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workflows by name, description, status or trigger…"
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon sx={{ fontSize: 19, color: 'text.disabled' }} />
                  </InputAdornment>
                ),
              },
            }}
          />

          {filteredWorkflows.length === 0 ? (
            <Card>
              <CardContent>
                <EmptyState
                  title="No matching workflows"
                  description="Nothing matches your search. Try different wording."
                  action={{ label: 'Clear search', onClick: () => setSearch('') }}
                />
              </CardContent>
            </Card>
          ) : (
            <Grid container spacing={2.5}>
              {filteredWorkflows.map((w, i) => (
                <Grid key={w.workflowId} size={{ xs: 12, md: 6, xl: 4 }}>
                  <WorkflowCard
                    workflow={w}
                    index={i}
                    busy={runningId === w.workflowId}
                    onExecute={runFromCard}
                    onEdit={(id) => {
                      setSelectedId(id);
                      setTab('design');
                    }}
                    onClone={cloneWorkflow}
                    onDelete={(id) => {
                      const target = workflows.find((x) => x.workflowId === id);
                      if (target) setDeleting(target);
                    }}
                  />
                </Grid>
              ))}
            </Grid>
          )}
        </>
      ) : (
        <>
          {/* Workflow selector + run bar */}
          <Card>
            <CardContent sx={{ p: 2 }}>
              <Stack direction={{ xs: 'column', lg: 'row' }} spacing={1.5} alignItems="center">
                <TextField
                  select
                  label="Workflow"
                  value={selectedId ?? ''}
                  onChange={(e) => setSelectedId(e.target.value)}
                  sx={{ minWidth: 260, width: { xs: '100%', lg: 'auto' } }}
                >
                  {workflows.map((w) => (
                    <MenuItem key={w.workflowId} value={w.workflowId}>
                      {w.name}
                    </MenuItem>
                  ))}
                </TextField>

                <TextField
                  label="Run input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Optional context passed to the first node"
                  sx={{ flex: 1, width: '100%' }}
                />

                <Stack direction="row" spacing={1} alignItems="center">
                  {selected && (
                    <>
                      <TextField
                        select
                        size="small"
                        label="Engine"
                        value={selected.engine}
                        onChange={(e) => switchWorkflowEngine(selected, e.target.value)}
                        sx={{ minWidth: 178 }}
                      >
                        {workflowEngines.map((engine) => (
                          <MenuItem
                            key={engine.value}
                            value={engine.value}
                            disabled={!engine.available}
                          >
                            {engine.label}
                          </MenuItem>
                        ))}
                      </TextField>
                      <Chip size="small" variant="outlined" label={selected.trigger} />
                      <Chip
                        size="small"
                        color={selected.status === 'Published' ? 'success' : 'default'}
                        variant="outlined"
                        label={selected.status}
                      />
                      <Chip
                        size="small"
                        variant="outlined"
                        label={`${selected.executions} runs`}
                      />
                    </>
                  )}
                  <Tooltip title="Edit workflow metadata">
                    <span>
                      <IconButton
                        onClick={() => {
                          if (!selected) return;
                          setEditing(selected);
                          setFormOpen(true);
                        }}
                        disabled={!selected}
                      >
                        <SettingsIcon />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Button
                    startIcon={<PlayArrowIcon />}
                    onClick={execute}
                    disabled={running || !selected}
                  >
                    {running ? 'Running…' : 'Run'}
                  </Button>
                  <Tooltip title="Delete workflow">
                    <IconButton
                      color="error"
                      onClick={() => selected && setDeleting(selected)}
                      disabled={!selected}
                    >
                      <DeleteIcon />
                    </IconButton>
                  </Tooltip>
                </Stack>
              </Stack>
            </CardContent>
          </Card>

          {/* Canvas + panels */}
          <Card sx={{ overflow: 'hidden' }}>
            <Stack direction={{ xs: 'column', lg: 'row' }} sx={{ height: { lg: 620 } }}>
              <Box
                sx={(t) => ({
                  width: { xs: '100%', lg: 152 },
                  flexShrink: 0,
                  borderRight: { lg: `1px solid ${t.vars.palette.divider}` },
                  borderBottom: { xs: `1px solid ${t.vars.palette.divider}`, lg: 'none' },
                  overflowY: 'auto',
                })}
              >
                <NodePalette onAdd={addNode} />
              </Box>

              <Box sx={{ flex: 1, minWidth: 0, height: { xs: 460, lg: '100%' } }}>
                <ReactFlow
                  // Remount per workflow so the `fitView` prop re-runs against
                  // the new graph's measured bounds.
                  key={selectedId ?? 'empty'}
                  nodes={nodes}
                  edges={edges}
                  onNodesChange={(c) => {
                    onNodesChange(c);
                    if (c.some((ch) => ch.type === 'position' || ch.type === 'remove')) {
                      setDirty(true);
                    }
                  }}
                  onEdgesChange={(c) => {
                    onEdgesChange(c);
                    setDirty(true);
                  }}
                  onConnect={onConnect}
                  onNodeClick={(_, node) => setSelectedNodeId(node.id)}
                  onPaneClick={() => setSelectedNodeId(null)}
                  nodeTypes={nodeTypes}
                  fitView
                  fitViewOptions={{ padding: 0.18 }}
                  minZoom={0.2}
                  proOptions={{ hideAttribution: true }}
                  colorMode={mode}
                >
                  <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
                  <Controls showInteractive={false} />
                  <MiniMap pannable zoomable nodeStrokeWidth={3} />
                </ReactFlow>
              </Box>

              <Box
                sx={(t) => ({
                  width: { xs: '100%', lg: 276 },
                  flexShrink: 0,
                  borderLeft: { lg: `1px solid ${t.vars.palette.divider}` },
                  borderTop: { xs: `1px solid ${t.vars.palette.divider}`, lg: 'none' },
                })}
              >
                <NodeInspector
                  node={selectedNode}
                  agents={agents}
                  crews={crews}
                  tools={tools}
                  onChange={patchNode}
                  onDelete={removeNode}
                />
              </Box>
            </Stack>
          </Card>

          {/* Run timeline */}
          <Card>
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2.5, py: 2 }}>
              <Box>
                <Typography variant="h6">Execution</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {run ? `Run ${run.runId}` : 'Node-by-node result of the last run'}
                </Typography>
              </Box>
            </Stack>
            <Divider />
            <CardContent>
              <RunTimeline run={run} />
            </CardContent>
          </Card>
        </>
      )}

      <ExecutionHistory
        open={historyOpen}
        workflowName={tab === 'design' ? selected?.name : undefined}
        runs={history}
        loading={historyLoading}
        busyRunId={busyRunId}
        onClose={() => setHistoryOpen(false)}
        onRefresh={() => loadHistory(tab === 'design' ? selectedId ?? undefined : undefined)}
        onPause={(runId) => controlRun(runId, 'pause')}
        onResume={(runId) => controlRun(runId, 'resume')}
        onCancel={(runId) => controlRun(runId, 'cancel')}
      />

      <WorkflowForm
        open={formOpen}
        workflow={editing}
        engines={workflowEngines}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSubmit={submitForm}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete workflow"
        message={`Delete "${deleting?.name}"? Its run history will be removed too.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </Stack>
  );
}

export default function WorkflowStudioPage() {
  return (
    <AppShell>
      <ReactFlowProvider>
        <StudioContent />
      </ReactFlowProvider>
    </AppShell>
  );
}
