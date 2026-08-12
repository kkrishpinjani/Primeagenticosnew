'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  InputAdornment,
  MenuItem,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RefreshIcon from '@mui/icons-material/Refresh';
import SchemaIcon from '@mui/icons-material/Schema';
import SearchIcon from '@mui/icons-material/Search';
import { motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import PageHeader from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import GraphCanvas, { colorForLabel } from '@/components/graphrag/GraphCanvas';
import AppShell from '@/components/layout/AppShell';
import { MONO_STACK } from '@/theme/theme';
import { graphApi } from '@/services/knowledgeApi';
import type {
  CypherResult,
  GraphHealth,
  GraphNode,
  GraphStats,
  Subgraph,
} from '@/types/knowledge';

const SAMPLE_QUERIES = [
  'MATCH (n) RETURN labels(n)[0] AS label, count(*) AS count',
  'MATCH (a)-[r]->(b) RETURN a.name AS from, type(r) AS rel, b.name AS to',
  'MATCH (n:Agent) RETURN n.name AS agent, n.role AS role',
];

function GraphContent() {
  const { enqueueSnackbar } = useSnackbar();

  const [health, setHealth] = React.useState<GraphHealth | null>(null);
  const [stats, setStats] = React.useState<GraphStats | null>(null);
  const [graph, setGraph] = React.useState<Subgraph>({ nodes: [], edges: [] });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [label, setLabel] = React.useState('');
  const [limit, setLimit] = React.useState(60);
  const [selected, setSelected] = React.useState<GraphNode | null>(null);
  const [term, setTerm] = React.useState('');

  const [tab, setTab] = React.useState<'graph' | 'query'>('graph');
  const [cypher, setCypher] = React.useState(SAMPLE_QUERIES[0]);
  const [result, setResult] = React.useState<CypherResult | null>(null);
  const [running, setRunning] = React.useState(false);
  const [queryError, setQueryError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const h = await graphApi.health();
      setHealth(h);
      if (!h.available) {
        setError(h.error ?? 'Neo4j is unreachable');
        return;
      }
      const [s, sub] = await Promise.all([
        graphApi.stats(),
        graphApi.subgraph(limit, label || undefined),
      ]);
      setStats(s);
      setGraph(sub);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the graph');
    } finally {
      setLoading(false);
    }
  }, [limit, label]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const labelOrder = React.useMemo(
    () => (stats?.labels ?? []).map((l) => l.label),
    [stats],
  );

  /** Neighbours of the selected node, with the relationship that links them. */
  const connected = React.useMemo(() => {
    if (!selected) return [];
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));

    return graph.edges.flatMap((edge) => {
      const isSource = edge.source === selected.id;
      const isTarget = edge.target === selected.id;
      if (!isSource && !isTarget) return [];

      const other = byId.get(isSource ? edge.target : edge.source);
      // An edge can point outside the loaded slice; skip those rather than
      // rendering a chip with no node behind it.
      if (!other || other.id === selected.id) return [];

      return [
        {
          node: other,
          relationship: edge.type,
          direction: isSource ? ('out' as const) : ('in' as const),
        },
      ];
    });
  }, [selected, graph]);

  const expand = async (node: GraphNode) => {
    setSelected(node);
    try {
      const sub = await graphApi.neighbours(node.id, 1);
      if (sub.nodes.length > 1) {
        // Merge, so expanding adds context rather than replacing the view.
        setGraph((prev) => {
          const nodes = new Map(prev.nodes.map((n) => [n.id, n]));
          sub.nodes.forEach((n) => nodes.set(n.id, n));
          const edges = new Map(prev.edges.map((e) => [e.id, e]));
          sub.edges.forEach((e) => edges.set(e.id, e));
          return { nodes: [...nodes.values()], edges: [...edges.values()] };
        });
      }
    } catch {
      // Expansion is a convenience; selection still works.
    }
  };

  const search = async () => {
    if (!term.trim()) return;
    try {
      const res = await graphApi.search(term.trim());
      if (res.nodes.length === 0) {
        enqueueSnackbar('No nodes matched', { variant: 'info' });
        return;
      }
      setGraph({ nodes: res.nodes, edges: [] });
      setSelected(res.nodes[0]);
      enqueueSnackbar(`${res.nodes.length} node(s) matched`, { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Search failed', { variant: 'error' });
    }
  };

  const runCypher = async () => {
    setRunning(true);
    setQueryError(null);
    setResult(null);
    try {
      setResult(await graphApi.query(cypher));
    } catch (err) {
      setQueryError(err instanceof Error ? err.message : 'Query failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Knowledge Graph"
        subtitle={
          health?.available
            ? `Live Neo4j at ${health.uri} — ${stats?.nodes ?? 0} nodes, ${stats?.relationships ?? 0} relationships`
            : 'GraphRAG explorer'
        }
        actions={
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load} disabled={loading}>
            Refresh
          </Button>
        }
      />

      {error && !loading ? (
        <Card>
          <CardContent>
            <ErrorState description={error} onRetry={load} />
          </CardContent>
        </Card>
      ) : (
        <>
          {stats && stats.ownedNodes > 0 && (
            <Alert severity="info" sx={{ py: 0.5 }}>
              This Neo4j is shared with other projects. {stats.ownedNodes} of {stats.nodes} nodes
              were created by PrimeAgenticOS (marked with a white dot); the rest are read-only here.
            </Alert>
          )}

          <Card>
            <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 1 }}>
              <Tab value="graph" label="Graph" />
              <Tab value="query" label="Cypher console" />
            </Tabs>
          </Card>

          {tab === 'graph' ? (
            <Grid container spacing={2.5}>
              <Grid size={{ xs: 12, lg: 8.5 }}>
                <Card sx={{ overflow: 'hidden' }}>
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={1.5}
                    alignItems="center"
                    sx={{ p: 2 }}
                  >
                    <TextField
                      value={term}
                      onChange={(e) => setTerm(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && search()}
                      placeholder="Find a node by name…"
                      sx={{ flex: 1, width: '100%' }}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                    <TextField
                      select
                      label="Label"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      sx={{ minWidth: 150 }}
                    >
                      <MenuItem value="">All labels</MenuItem>
                      {(stats?.labels ?? []).map((l) => (
                        <MenuItem key={l.label} value={l.label}>
                          {l.label} ({l.count})
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      select
                      label="Limit"
                      value={limit}
                      onChange={(e) => setLimit(Number(e.target.value))}
                      sx={{ minWidth: 100 }}
                    >
                      {[25, 60, 120, 250].map((n) => (
                        <MenuItem key={n} value={n}>
                          {n}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Stack>
                  <Divider />

                  <Box sx={{ height: 620, color: 'text.primary' }}>
                    {loading ? (
                      <Skeleton variant="rectangular" height="100%" />
                    ) : (
                      <GraphCanvas
                        nodes={graph.nodes}
                        edges={graph.edges}
                        labelOrder={labelOrder}
                        selectedId={selected?.id ?? null}
                        onSelect={expand}
                      />
                    )}
                  </Box>

                  <Divider />
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ p: 1.5 }}>
                    {(stats?.labels ?? []).slice(0, 10).map((l) => (
                      <Chip
                        key={l.label}
                        size="small"
                        label={`${l.label} (${l.count})`}
                        onClick={() => setLabel(l.label === label ? '' : l.label)}
                        variant={label === l.label ? 'filled' : 'outlined'}
                        sx={{
                          cursor: 'pointer',
                          borderColor: colorForLabel(l.label, labelOrder),
                          '& .MuiChip-label': { color: 'text.primary' },
                          bgcolor:
                            label === l.label
                              ? `color-mix(in srgb, ${colorForLabel(l.label, labelOrder)} 22%, transparent)`
                              : undefined,
                        }}
                      />
                    ))}
                  </Stack>
                </Card>
              </Grid>

              <Grid size={{ xs: 12, lg: 3.5 }}>
                <Stack spacing={2.5}>
                  <Card>
                    <CardContent>
                      <Typography variant="h6" sx={{ mb: 1.5 }}>
                        {selected ? 'Selected node' : 'Graph statistics'}
                      </Typography>

                      {selected ? (
                        <Stack spacing={1.5}>
                          <Box>
                            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                              {selected.title}
                            </Typography>
                            <Stack direction="row" spacing={0.5} sx={{ mt: 0.5 }} flexWrap="wrap" useFlexGap>
                              {selected.labels.map((l) => (
                                <Chip key={l} size="small" label={l} />
                              ))}
                              {selected.owned && (
                                <Chip size="small" color="primary" label="created here" />
                              )}
                            </Stack>
                          </Box>
                          <Divider />
                          <Stack spacing={0.75}>
                            {Object.entries(selected.properties).map(([k, v]) => (
                              <Stack key={k} direction="row" justifyContent="space-between" spacing={1}>
                                <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                                  {k}
                                </Typography>
                                <Typography
                                  variant="caption"
                                  sx={{ fontWeight: 600, maxWidth: '62%', textAlign: 'right' }}
                                >
                                  {String(v)}
                                </Typography>
                              </Stack>
                            ))}
                          </Stack>

                          <Divider />

                          {/* Neighbours, as a list you can walk. Clicking one
                              selects it and pulls in its own neighbourhood. */}
                          <Stack direction="row" alignItems="center" spacing={1}>
                            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                              Connected nodes
                            </Typography>
                            <Chip size="small" label={connected.length} />
                          </Stack>

                          {connected.length === 0 ? (
                            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                              No relationships loaded for this node.
                            </Typography>
                          ) : (
                            <Stack spacing={0.75}>
                              {connected.map(({ node, relationship, direction }) => (
                                <Chip
                                  key={`${relationship}-${node.id}-${direction}`}
                                  size="small"
                                  variant="outlined"
                                  onClick={() => expand(node)}
                                  label={
                                    <Box component="span" sx={{ display: 'flex', gap: 0.75 }}>
                                      <Box
                                        component="span"
                                        sx={{ color: 'text.disabled', fontSize: '0.7rem' }}
                                      >
                                        {direction === 'out' ? '→' : '←'} {relationship}
                                      </Box>
                                      <Box component="span">{node.title}</Box>
                                    </Box>
                                  }
                                  sx={{
                                    cursor: 'pointer',
                                    justifyContent: 'flex-start',
                                    borderColor: colorForLabel(node.labels[0] ?? '', labelOrder),
                                    '& .MuiChip-label': { overflow: 'hidden' },
                                  }}
                                />
                              ))}
                            </Stack>
                          )}

                          <Button size="small" variant="outlined" onClick={() => setSelected(null)}>
                            Clear selection
                          </Button>
                        </Stack>
                      ) : (
                        <Stack spacing={1.25}>
                          {(stats?.relationshipTypes ?? []).map((r, i) => (
                            <Stack
                              key={r.type}
                              component={motion.div}
                              initial={{ opacity: 0, x: -8 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ delay: i * 0.05 }}
                              direction="row"
                              justifyContent="space-between"
                            >
                              <Typography variant="body2" sx={{ fontFamily: MONO_STACK, fontSize: '0.75rem' }}>
                                {r.type}
                              </Typography>
                              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                                {r.count}
                              </Typography>
                            </Stack>
                          ))}
                          <Typography variant="caption" sx={{ color: 'text.disabled', mt: 1 }}>
                            Click any node to inspect it and pull in its neighbours.
                          </Typography>
                        </Stack>
                      )}
                    </CardContent>
                  </Card>
                </Stack>
              </Grid>
            </Grid>
          ) : (
            <Card>
              <CardContent>
                <Stack spacing={2}>
                  <Alert severity="info" sx={{ py: 0.5 }}>
                    Read-only console. CREATE, MERGE, SET and DELETE are rejected — this Neo4j is
                    shared with other projects.
                  </Alert>

                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    {SAMPLE_QUERIES.map((q) => (
                      <Chip
                        key={q}
                        size="small"
                        variant="outlined"
                        label={q.length > 46 ? `${q.slice(0, 46)}…` : q}
                        onClick={() => setCypher(q)}
                        sx={{ cursor: 'pointer' }}
                      />
                    ))}
                  </Stack>

                  <TextField
                    multiline
                    rows={4}
                    fullWidth
                    value={cypher}
                    onChange={(e) => setCypher(e.target.value)}
                    slotProps={{ input: { sx: { fontFamily: MONO_STACK, fontSize: '0.8125rem' } } }}
                  />

                  <Box>
                    <Button
                      onClick={runCypher}
                      disabled={running || !cypher.trim()}
                      startIcon={<PlayArrowIcon />}
                    >
                      {running ? 'Running…' : 'Run query'}
                    </Button>
                  </Box>

                  {queryError && <Alert severity="error">{queryError}</Alert>}

                  {result && (
                    <Box>
                      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                        {result.rowCount} row{result.rowCount === 1 ? '' : 's'}
                      </Typography>
                      <Box
                        sx={(t) => ({
                          mt: 1,
                          border: 1,
                          borderColor: t.vars.palette.divider,
                          borderRadius: 2,
                          overflow: 'auto',
                          maxHeight: 420,
                        })}
                      >
                        <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse' }}>
                          <Box component="thead">
                            <Box component="tr">
                              {result.columns.map((col) => (
                                <Box
                                  key={col}
                                  component="th"
                                  sx={(t) => ({
                                    textAlign: 'left',
                                    px: 1.5,
                                    py: 1,
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    borderBottom: 1,
                                    borderColor: t.vars.palette.divider,
                                    bgcolor: t.vars.palette.agentic.surfaceHover,
                                    position: 'sticky',
                                    top: 0,
                                  })}
                                >
                                  {col}
                                </Box>
                              ))}
                            </Box>
                          </Box>
                          <Box component="tbody">
                            {result.rows.map((row, i) => (
                              <Box component="tr" key={i}>
                                {result.columns.map((col) => (
                                  <Box
                                    key={col}
                                    component="td"
                                    sx={(t) => ({
                                      px: 1.5,
                                      py: 0.875,
                                      fontSize: '0.75rem',
                                      fontFamily: MONO_STACK,
                                      borderBottom: 1,
                                      borderColor: t.vars.palette.divider,
                                    })}
                                  >
                                    {row[col] === null || row[col] === undefined
                                      ? '—'
                                      : String(row[col])}
                                  </Box>
                                ))}
                              </Box>
                            ))}
                          </Box>
                        </Box>
                      </Box>
                    </Box>
                  )}

                  {!result && !queryError && !running && (
                    <EmptyState
                      dense
                      icon={SchemaIcon}
                      title="No results yet"
                      description="Run a query to explore the graph as tabular data."
                    />
                  )}
                </Stack>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </Stack>
  );
}

export default function GraphRAGPage() {
  return (
    <AppShell>
      <GraphContent />
    </AppShell>
  );
}
