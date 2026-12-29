'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  MenuItem,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import DownloadIcon from '@mui/icons-material/Download';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { useSnackbar } from 'notistack';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import PageHeader from '@/components/common/PageHeader';
import StatCard from '@/components/common/StatCard';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import OntologyGraph from '@/components/ontology/OntologyGraph';
import { AssistantTab, ExploreTab, ReasoningTab, VersionsTab } from '@/components/ontology/OntologyTabs';
import { ontologyService } from '@/services/ontology';
import type {
  OntologyCandidate,
  OntologyGraphData,
  OntologySummary,
  ValidationReport,
} from '@/types/ontology';

const ACCEPT =
  '.csv,.tsv,.xlsx,.json,.yaml,.yml,.xml,.sql,.sqlite,.parquet,.ttl,.owl,.rdf,.pdf,.docx,.pptx,.txt,.md,.html';

/** A small relational schema so the graph can be tried without bringing a file. */
const SAMPLE_SQL = `CREATE TABLE customers (
  customer_id INT PRIMARY KEY,
  name VARCHAR(100),
  email VARCHAR(120)
);
CREATE TABLE products (
  product_id INT PRIMARY KEY,
  title VARCHAR(120),
  price DECIMAL(10,2)
);
CREATE TABLE orders (
  order_id INT PRIMARY KEY,
  customer_id INT,
  placed_at DATETIME,
  FOREIGN KEY (customer_id) REFERENCES customers(customer_id)
);
CREATE TABLE order_items (
  item_id INT PRIMARY KEY,
  order_id INT,
  product_id INT,
  quantity INT,
  FOREIGN KEY (order_id) REFERENCES orders(order_id),
  FOREIGN KEY (product_id) REFERENCES products(product_id)
);
`;

function errMsg(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

/** Selected-class details: its properties and what it connects to. */
function Inspector({
  graph,
  selectedId,
  onSelect,
}: {
  graph: OntologyGraphData | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const node = graph?.nodes.find((n) => n.id === selectedId) ?? null;
  if (!graph || !node) {
    return (
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        Click a class in the graph to see its properties and relationships.
      </Typography>
    );
  }
  const links = graph.edges.filter((e) => e.source === node.id || e.target === node.id);
  return (
    <Stack spacing={1.5}>
      <Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {node.label}
        </Typography>
        {node.comment && (
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {node.comment}
          </Typography>
        )}
      </Box>
      <Divider />
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        Properties ({node.dataProperties.length})
      </Typography>
      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
        {node.dataProperties.length === 0 && (
          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
            None
          </Typography>
        )}
        {node.dataProperties.map((p) => (
          <Chip key={p} size="small" variant="outlined" label={p} />
        ))}
      </Stack>
      <Divider />
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        Relationships ({links.length})
      </Typography>
      <Stack spacing={0.75}>
        {links.length === 0 && (
          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
            None
          </Typography>
        )}
        {links.map((e) => {
          const outgoing = e.source === node.id;
          const other = outgoing ? e.target : e.source;
          return (
            <Chip
              key={e.id}
              size="small"
              variant="outlined"
              onClick={() => onSelect(other)}
              label={`${outgoing ? '→' : '←'} ${e.label}  ${other}`}
              sx={{ justifyContent: 'flex-start', cursor: 'pointer' }}
            />
          );
        })}
      </Stack>
    </Stack>
  );
}

function OntologyContent() {
  const { enqueueSnackbar } = useSnackbar();
  const fileInput = React.useRef<HTMLInputElement>(null);

  const [list, setList] = React.useState<OntologySummary[]>([]);
  const [activeId, setActiveId] = React.useState<number | null>(null);
  const [graph, setGraph] = React.useState<OntologyGraphData | null>(null);
  const [report, setReport] = React.useState<ValidationReport | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [tab, setTab] = React.useState<'graph' | 'classes' | 'explore' | 'validation' | 'reasoning' | 'versions' | 'assistant'>('graph');
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [fullscreen, setFullscreen] = React.useState(false);

  const [importing, setImporting] = React.useState(false);
  const [candidate, setCandidate] = React.useState<{ name: string; data: OntologyCandidate } | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  const [reloadKey, setReloadKey] = React.useState(0);
  const active = list.find((o) => o.id === activeId) ?? null;

  const loadList = React.useCallback(
    async (selectId?: number) => {
      setError(null);
      try {
        const items = await ontologyService.list();
        setList(items);
        setActiveId((prev) => selectId ?? (items.some((o) => o.id === prev) ? prev : (items[0]?.id ?? null)));
      } catch (err) {
        setError(errMsg(err, 'Failed to load ontologies'));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    void loadList();
  }, [loadList]);

  React.useEffect(() => {
    setSelectedId(null);
    if (activeId === null) {
      setGraph(null);
      setReport(null);
      return;
    }
    let cancelled = false;
    Promise.all([ontologyService.graph(activeId), ontologyService.validate(activeId)])
      .then(([g, r]) => {
        if (cancelled) return;
        setGraph(g);
        setReport(r);
      })
      .catch((err) => {
        if (!cancelled) enqueueSnackbar(errMsg(err, 'Failed to load the ontology'), { variant: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, reloadKey, enqueueSnackbar]);

  /** The model changed (assistant, rollback): refresh stats, graph and validation. */
  const refresh = React.useCallback(() => {
    void loadList();
    setReloadKey((k) => k + 1);
  }, [loadList]);

  const analyze = async (file: File) => {
    setImporting(true);
    try {
      const data = await ontologyService.analyze(file);
      setCandidate({ name: file.name.replace(/\.[^.]+$/, '') || 'Untitled ontology', data });
    } catch (err) {
      enqueueSnackbar(errMsg(err, 'Could not read that file'), { variant: 'error' });
    } finally {
      setImporting(false);
    }
  };

  const save = async () => {
    if (!candidate) return;
    setSaving(true);
    try {
      const created = await ontologyService.create(
        candidate.name.trim() || 'Untitled ontology',
        candidate.data.model,
        candidate.data.format,
      );
      setCandidate(null);
      setTab('graph');
      await loadList(created.id);
      enqueueSnackbar('Ontology saved', { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(errMsg(err, 'Could not save the ontology'), { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!active) return;
    try {
      await ontologyService.delete(active.id);
      setConfirmDelete(false);
      setActiveId(null);
      await loadList();
      enqueueSnackbar('Ontology deleted', { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(errMsg(err, 'Could not delete the ontology'), { variant: 'error' });
    }
  };

  const download = async (format: 'turtle' | 'xml') => {
    if (!active) return;
    try {
      await ontologyService.download(active.id, format);
    } catch (err) {
      enqueueSnackbar(errMsg(err, 'Export failed'), { variant: 'error' });
    }
  };

  const importActions = (
    <>
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void analyze(file);
        }}
      />
      <Button
        variant="outlined"
        onClick={() => void analyze(new File([SAMPLE_SQL], 'shop_sample.sql', { type: 'text/plain' }))}
        disabled={importing}
      >
        Try a sample
      </Button>
      <Button
        startIcon={importing ? <CircularProgress size={16} color="inherit" /> : <UploadFileIcon />}
        onClick={() => fileInput.current?.click()}
        disabled={importing}
      >
        Import source
      </Button>
    </>
  );

  const graphToolbar = (
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: 1 }}>
      <Stack direction="row" spacing={1}>
        <Chip size="small" variant="outlined" label="—▶ relationship" />
        <Chip size="small" variant="outlined" label="- -▶ subClassOf" />
      </Stack>
      {!fullscreen && (
        <Tooltip title="Full screen">
          <IconButton onClick={() => setFullscreen(true)} aria-label="Full screen graph">
            <FullscreenIcon />
          </IconButton>
        </Tooltip>
      )}
    </Stack>
  );

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Advanced Ontology"
        subtitle="Turn databases, files and documents into a governed ontology — then explore it as a graph."
        actions={importActions}
      />

      {error ? (
        <Card>
          <CardContent>
            <ErrorState description={error} onRetry={() => void loadList()} />
          </CardContent>
        </Card>
      ) : loading ? (
        <Skeleton variant="rounded" height={420} />
      ) : list.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AccountTreeIcon}
              title="No ontologies yet"
              description="Import a CSV, Excel, SQL, JSON, RDF or document file to generate one — or try the built-in sample."
              action={{
                label: 'Try a sample',
                onClick: () =>
                  void analyze(new File([SAMPLE_SQL], 'shop_sample.sql', { type: 'text/plain' })),
              }}
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
            <TextField
              select
              label="Ontology"
              size="small"
              value={activeId ?? ''}
              onChange={(e) => setActiveId(Number(e.target.value))}
              sx={{ minWidth: 280 }}
            >
              {list.map((o) => (
                <MenuItem key={o.id} value={o.id}>
                  {o.name}
                </MenuItem>
              ))}
            </TextField>
            {active && <Chip size="small" label={active.status} />}
            <Box sx={{ flex: 1 }} />
            <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={() => void download('turtle')}>
              Turtle
            </Button>
            <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={() => void download('xml')}>
              OWL
            </Button>
            <Button
              size="small"
              color="error"
              variant="outlined"
              startIcon={<DeleteOutlineIcon />}
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </Button>
          </Stack>

          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <StatCard title="Classes" value={active?.stats.classes ?? 0} icon={AccountTreeIcon} />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <StatCard title="Data properties" value={active?.stats.dataProperties ?? 0} icon={AccountTreeIcon} />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <StatCard title="Relationships" value={active?.stats.objectProperties ?? 0} icon={AccountTreeIcon} />
            </Grid>
          </Grid>

          <Card>
            <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ px: 1 }}>
              <Tab value="graph" label="Graph" />
              <Tab value="classes" label="Classes" />
              <Tab value="explore" label="Explore & Query" />
              <Tab value="validation" label={`Validation${report ? ` (${report.errors + report.warnings})` : ''}`} />
              <Tab value="reasoning" label="Reasoning" />
              <Tab value="versions" label="Versions" />
              <Tab value="assistant" label="AI Assistant" />
            </Tabs>
          </Card>

          {tab === 'graph' && (
            <Grid container spacing={2.5}>
              <Grid size={{ xs: 12, lg: 9 }}>
                <Card sx={{ overflow: 'hidden' }}>
                  {graphToolbar}
                  <Divider />
                  <Box sx={{ height: 640 }}>
                    {!fullscreen && (
                      <OntologyGraph data={graph} selectedId={selectedId} onSelect={setSelectedId} />
                    )}
                  </Box>
                </Card>
              </Grid>
              <Grid size={{ xs: 12, lg: 3 }}>
                <Card>
                  <CardContent>
                    <Typography variant="h6" sx={{ mb: 1.5 }}>
                      Class details
                    </Typography>
                    <Inspector graph={graph} selectedId={selectedId} onSelect={setSelectedId} />
                  </CardContent>
                </Card>
              </Grid>
            </Grid>
          )}

          {tab === 'classes' && (
            <Card>
              <CardContent>
                <Stack divider={<Divider />} spacing={1.5}>
                  {(graph?.nodes ?? []).map((n) => (
                    <Stack key={n.id} direction="row" spacing={2} alignItems="flex-start">
                      <Box sx={{ width: 200, flexShrink: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          {n.label}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {n.comment}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                        {n.dataProperties.map((p) => (
                          <Chip key={p} size="small" variant="outlined" label={p} />
                        ))}
                      </Stack>
                    </Stack>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          )}

          {activeId !== null && tab === 'explore' && <ExploreTab id={activeId} graph={graph} />}
          {activeId !== null && tab === 'reasoning' && <ReasoningTab id={activeId} />}
          {activeId !== null && tab === 'versions' && <VersionsTab id={activeId} onChanged={refresh} />}
          {activeId !== null && tab === 'assistant' && <AssistantTab id={activeId} onChanged={refresh} />}

          {tab === 'validation' && (
            <Card>
              <CardContent>
                {!report ? (
                  <Skeleton variant="rounded" height={120} />
                ) : (
                  <Stack spacing={2}>
                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                      <Chip color={report.errors ? 'error' : 'success'} label={`Health ${report.health}`} />
                      <Chip variant="outlined" label={`${report.checks} checks`} />
                      <Chip variant="outlined" label={`${report.passed} passed`} />
                      <Chip variant="outlined" color="error" label={`${report.errors} errors`} />
                      <Chip variant="outlined" color="warning" label={`${report.warnings} warnings`} />
                    </Stack>
                    {report.issues.length === 0 ? (
                      <Alert severity="success">No issues found.</Alert>
                    ) : (
                      <Stack spacing={1}>
                        {report.issues.map((i) => (
                          <Alert
                            key={i.id}
                            severity={i.severity === 'error' ? 'error' : i.severity === 'warning' ? 'warning' : 'info'}
                            sx={{ py: 0.25 }}
                          >
                            {i.message}
                          </Alert>
                        ))}
                      </Stack>
                    )}
                  </Stack>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Full-screen graph */}
      <Dialog fullScreen open={fullscreen} onClose={() => setFullscreen(false)}>
        <Stack direction="row" alignItems="center" sx={{ px: 2, py: 1, borderBottom: 1, borderColor: 'divider' }}>
          <Typography variant="h6" sx={{ flex: 1 }}>
            {active?.name ?? 'Ontology'} — graph
          </Typography>
          <Tooltip title="Exit full screen">
            <IconButton onClick={() => setFullscreen(false)} aria-label="Exit full screen">
              <CloseIcon />
            </IconButton>
          </Tooltip>
        </Stack>
        <Box sx={{ flex: 1, position: 'relative', minHeight: 0 }}>
          {fullscreen && <OntologyGraph data={graph} selectedId={selectedId} onSelect={setSelectedId} />}
          {selectedId && (
            <Card sx={{ position: 'absolute', top: 16, right: 16, width: 300, maxHeight: '80%', overflow: 'auto', zIndex: 5 }}>
              <CardContent>
                <Inspector graph={graph} selectedId={selectedId} onSelect={setSelectedId} />
              </CardContent>
            </Card>
          )}
        </Box>
      </Dialog>

      {/* Review an imported source before saving */}
      <Dialog open={Boolean(candidate)} onClose={() => !saving && setCandidate(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Review generated ontology</DialogTitle>
        <DialogContent>
          {candidate && (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField
                label="Name"
                value={candidate.name}
                onChange={(e) => setCandidate({ ...candidate, name: e.target.value })}
                fullWidth
              />
              <Stack direction="row" spacing={1}>
                <Chip label={`${candidate.data.stats.classes} classes`} />
                <Chip label={`${candidate.data.stats.dataProperties} properties`} />
                <Chip label={`${candidate.data.stats.objectProperties} relationships`} />
              </Stack>
              {candidate.data.warnings.map((w) => (
                <Alert key={w} severity="warning" sx={{ py: 0.25 }}>
                  {w}
                </Alert>
              ))}
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Nothing is stored until you save. Classes: {candidate.data.model.classes.map((c) => c.name).join(', ') || '—'}
              </Typography>
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="text" onClick={() => setCandidate(null)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving || !candidate?.data.stats.classes}>
            {saving ? 'Saving…' : 'Save ontology'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete ontology?"
        message={`“${active?.name ?? ''}” and its versions will be permanently deleted.`}
        confirmLabel="Delete"
        destructive
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />
    </Stack>
  );
}

export default function AdvancedOntologyPage() {
  return (
    <AppShell>
      <OntologyContent />
    </AppShell>
  );
}
