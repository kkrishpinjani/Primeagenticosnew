'use client';

/**
 * Embedded n8n Workflow Automation Studio — execution monitoring (Sprint 21).
 *
 * Every row is real execution history read live from the connected n8n
 * instance (status/duration/node results come from n8n's own execution
 * record, see `n8n_execution_service._map_execution` on the backend) — this
 * is not a locally-mirrored log the way Dify's execution table is, since
 * n8n's public API genuinely exposes execution history.
 */

import * as React from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Drawer,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import CancelIcon from '@mui/icons-material/Cancel';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloseIcon from '@mui/icons-material/Close';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import ReplayIcon from '@mui/icons-material/Replay';
import SearchIcon from '@mui/icons-material/Search';
import TimerIcon from '@mui/icons-material/Timer';
import type { SvgIconComponent } from '@mui/icons-material';

import { EmptyState } from '@/components/common/StateViews';
import type { N8nExecution, N8nStatus } from '@/types/n8n';

interface N8nExecutionsProps {
  executions: N8nExecution[];
  loading?: boolean;
  onRetry: (executionId: string) => Promise<void>;
  onCancel: (executionId: string) => Promise<void>;
  onFetchDetail: (executionId: string) => Promise<N8nExecution>;
}

const STATUS_CONFIG: Record<N8nStatus, { label: string; color: 'default' | 'success' | 'warning' | 'error' | 'primary'; icon: SvgIconComponent }> = {
  active: { label: 'Active', color: 'success', icon: CheckCircleIcon },
  inactive: { label: 'Inactive', color: 'default', icon: ErrorOutlineIcon },
  running: { label: 'Running', color: 'primary', icon: PlayCircleIcon },
  success: { label: 'Success', color: 'success', icon: CheckCircleIcon },
  failed: { label: 'Failed', color: 'error', icon: ErrorOutlineIcon },
  waiting: { label: 'Waiting', color: 'warning', icon: TimerIcon },
  cancelled: { label: 'Cancelled', color: 'default', icon: CancelIcon },
  unknown: { label: 'Unknown', color: 'default', icon: ErrorOutlineIcon },
};

function formatDuration(ms?: number | null): string {
  if (!ms) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

function MetadataRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Stack direction="row" justifyContent="space-between" sx={{ py: 0.5 }}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 600, textAlign: 'right', maxWidth: '60%', wordBreak: 'break-word' }}>
        {value}
      </Typography>
    </Stack>
  );
}

function ExecutionDetailsDrawer({
  execution,
  onClose,
  onRetry,
  onCancel,
  onFetchDetail,
}: {
  execution: N8nExecution | null;
  onClose: () => void;
  onRetry: (id: string) => Promise<void>;
  onCancel: (id: string) => Promise<void>;
  onFetchDetail: (id: string) => Promise<N8nExecution>;
}) {
  const [tab, setTab] = React.useState<'overview' | 'nodes'>('overview');
  const [busy, setBusy] = React.useState(false);
  const [detail, setDetail] = React.useState<N8nExecution | null>(execution);
  const [loadingDetail, setLoadingDetail] = React.useState(false);

  React.useEffect(() => {
    setTab('overview');
    setDetail(execution);
    // List rows never carry node-level results (n8n's list endpoint omits
    // them to avoid one detailed fetch per row) — fetch the real detail once
    // a specific execution is actually opened.
    if (execution && !execution.dataAvailable) {
      setLoadingDetail(true);
      onFetchDetail(execution.id)
        .then((full) => setDetail(full))
        .catch(() => {})
        .finally(() => setLoadingDetail(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [execution?.id]);

  if (!execution) return null;
  const current = detail ?? execution;
  const config = STATUS_CONFIG[current.status];

  return (
    <Drawer anchor="right" open={Boolean(execution)} onClose={onClose}>
      <Box sx={{ width: { xs: '100vw', sm: 480 }, p: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 2 }}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <config.icon fontSize="small" color={config.color === 'default' ? undefined : config.color} />
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                {current.workflowName || current.workflowId}
              </Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Execution #{current.id}
            </Typography>
          </Box>
          <IconButton size="small" onClick={onClose}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>

        <Stack direction="row" spacing={1} sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
          <Chip size="small" label={config.label} color={config.color} />
          {current.status === 'running' && (
            <Chip
              size="small"
              icon={<CancelIcon sx={{ fontSize: 14 }} />}
              label={busy ? 'Cancelling…' : 'Cancel'}
              onClick={() => {
                setBusy(true);
                void onCancel(current.id).finally(() => setBusy(false));
              }}
              disabled={busy}
              color="error"
              variant="outlined"
            />
          )}
          {current.status === 'failed' && (
            <Chip
              size="small"
              icon={<ReplayIcon sx={{ fontSize: 14 }} />}
              label={busy ? 'Retrying…' : 'Retry'}
              onClick={() => {
                setBusy(true);
                void onRetry(current.id).finally(() => setBusy(false));
              }}
              disabled={busy}
              color="primary"
              variant="outlined"
            />
          )}
        </Stack>

        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
          <Tab value="overview" label="Overview" />
          <Tab value="nodes" label="Node Results" />
        </Tabs>

        {tab === 'overview' && (
          <Stack spacing={2}>
            {current.error && <Alert severity="error">{current.error.message}</Alert>}
            <Grid container spacing={1}>
              <Grid size={{ xs: 6, sm: 4 }}>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Duration
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  {formatDuration(current.durationMs)}
                </Typography>
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Trigger
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  {current.triggerType}
                </Typography>
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Nodes
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  {loadingDetail ? '…' : current.nodeResults.length}
                </Typography>
              </Grid>
            </Grid>
            <Divider />
            <MetadataRow label="Workflow" value={current.workflowName || current.workflowId} />
            <MetadataRow label="Mode" value={current.mode} />
            <MetadataRow label="Started" value={current.startedAt ? new Date(current.startedAt).toLocaleString() : '—'} />
            <MetadataRow label="Stopped" value={current.stoppedAt ? new Date(current.stoppedAt).toLocaleString() : 'Running'} />
            <MetadataRow label="Environment" value={current.environment} />
            {current.retryOfExecutionId && <MetadataRow label="Retry Of" value={`#${current.retryOfExecutionId}`} />}
            {current.error && (
              <>
                <Divider />
                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                  ERROR NODE
                </Typography>
                <Typography variant="body2">{current.error.nodeName || 'Unknown node'}</Typography>
              </>
            )}
          </Stack>
        )}

        {tab === 'nodes' &&
          (loadingDetail ? (
            <Skeleton variant="rounded" height={160} />
          ) : current.nodeResults.length === 0 ? (
            <EmptyState icon={PlayCircleIcon} title="No node-level detail available" description="This execution did not return node-by-node results." dense />
          ) : (
            <Stack spacing={1}>
              {current.nodeResults.map((node, i) => (
                <Accordion key={`${node.nodeId}-${i}`} disableGutters>
                  <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ width: '100%' }}>
                      {node.status === 'failed' ? <ErrorOutlineIcon color="error" fontSize="small" /> : <CheckCircleIcon color="success" fontSize="small" />}
                      <Typography sx={{ fontWeight: 600 }}>{node.nodeName}</Typography>
                      <Box sx={{ flex: 1 }} />
                      {node.durationMs != null && (
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {formatDuration(node.durationMs)}
                        </Typography>
                      )}
                    </Stack>
                  </AccordionSummary>
                  <AccordionDetails>
                    <Stack spacing={1}>
                      {node.error && <Alert severity="error">{node.error.message}</Alert>}
                      {node.itemCount != null && (
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {node.itemCount} item{node.itemCount === 1 ? '' : 's'} produced
                        </Typography>
                      )}
                    </Stack>
                  </AccordionDetails>
                </Accordion>
              ))}
            </Stack>
          ))}
      </Box>
    </Drawer>
  );
}

export default function N8nExecutions({ executions, loading = false, onRetry, onCancel, onFetchDetail }: N8nExecutionsProps) {
  const [statusFilter, setStatusFilter] = React.useState<N8nStatus | 'all'>('all');
  const [search, setSearch] = React.useState('');
  const [selected, setSelected] = React.useState<N8nExecution | null>(null);

  const filtered = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    return executions.filter((e) => {
      const matchesStatus = statusFilter === 'all' || e.status === statusFilter;
      const matchesSearch = !needle || e.workflowName.toLowerCase().includes(needle) || e.id.toLowerCase().includes(needle);
      return matchesStatus && matchesSearch;
    });
  }, [executions, statusFilter, search]);

  const summary = React.useMemo(() => {
    const completed = executions.filter((e) => e.status === 'success' || e.status === 'failed');
    const avgDuration = completed.length ? completed.reduce((sum, e) => sum + (e.durationMs ?? 0), 0) / completed.length : 0;
    const successRate = completed.length ? (completed.filter((e) => e.status === 'success').length / completed.length) * 100 : 0;
    const running = executions.filter((e) => e.status === 'running').length;
    return { total: executions.length, avgDuration, successRate, running };
  }, [executions]);

  if (loading && executions.length === 0) {
    return <Skeleton variant="rounded" height={280} />;
  }

  return (
    <Stack spacing={3}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Card>
            <CardContent>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Total Executions
              </Typography>
              <Typography variant="h5" sx={{ fontWeight: 750 }}>
                {summary.total.toLocaleString()}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Card>
            <CardContent>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Success Rate
              </Typography>
              <Typography variant="h5" sx={{ fontWeight: 750 }}>
                {summary.successRate.toFixed(1)}%
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Card>
            <CardContent>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Avg Duration
              </Typography>
              <Typography variant="h5" sx={{ fontWeight: 750 }}>
                {formatDuration(summary.avgDuration)}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Card>
            <CardContent>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Running Now
              </Typography>
              <Typography variant="h5" sx={{ fontWeight: 750 }}>
                {summary.running}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 8 }}>
          <TextField
            fullWidth
            size="small"
            value={search}
            placeholder="Search by workflow or execution id…"
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} /></InputAdornment> } }}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <TextField select fullWidth size="small" label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as N8nStatus | 'all')}>
            <MenuItem value="all">All statuses</MenuItem>
            {(['running', 'success', 'failed', 'waiting', 'cancelled'] as N8nStatus[]).map((s) => (
              <MenuItem key={s} value={s}>
                {STATUS_CONFIG[s].label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
      </Grid>

      {filtered.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={PlayCircleIcon}
              title={executions.length === 0 ? 'No executions yet' : 'No matching executions'}
              description={executions.length === 0 ? 'Run a workflow from the Studio tab to see activity here.' : 'Try a different search term or status filter.'}
            />
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={1}>
          {filtered.map((execution) => {
            const config = STATUS_CONFIG[execution.status];
            return (
              <Card key={execution.id} variant="outlined" sx={{ cursor: 'pointer', '&:hover': { borderColor: 'primary.main' } }} onClick={() => setSelected(execution)}>
                <CardContent sx={{ py: 1.5 }}>
                  <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1}>
                    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                      <config.icon fontSize="small" color={config.color === 'default' ? undefined : config.color} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                          {execution.workflowName || execution.workflowId}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {execution.startedAt ? new Date(execution.startedAt).toLocaleString() : 'Not started'}
                        </Typography>
                      </Box>
                    </Stack>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Chip size="small" label={config.label} color={config.color} variant="outlined" />
                      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                        {formatDuration(execution.durationMs)}
                      </Typography>
                      <Chip size="small" label={execution.triggerType} variant="outlined" />
                    </Stack>
                  </Stack>
                </CardContent>
              </Card>
            );
          })}
        </Stack>
      )}

      <ExecutionDetailsDrawer execution={selected} onClose={() => setSelected(null)} onRetry={onRetry} onCancel={onCancel} onFetchDetail={onFetchDetail} />
    </Stack>
  );
}
