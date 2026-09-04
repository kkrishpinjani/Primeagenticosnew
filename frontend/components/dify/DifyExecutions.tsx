'use client';

/**
 * Embedded Dify AI Application Studio — execution monitoring (Sprint 20).
 *
 * Every row is a real invocation the platform made against a real Dify
 * application, with status/tokens/latency/error taken from Dify's own
 * response (see `dify_app_service.invoke` on the backend).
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
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloseIcon from '@mui/icons-material/Close';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import SearchIcon from '@mui/icons-material/Search';
import StopCircleIcon from '@mui/icons-material/StopCircle';
import type { SvgIconComponent } from '@mui/icons-material';

import { EmptyState } from '@/components/common/StateViews';
import type { DifyExecution, DifyExecutionStatus } from '@/types/dify';

interface DifyExecutionsProps {
  executions: DifyExecution[];
  loading?: boolean;
  onStop: (executionId: string) => Promise<void>;
}

const STATUS_CONFIG: Record<DifyExecutionStatus, { label: string; color: 'default' | 'success' | 'warning' | 'error' | 'primary'; icon: SvgIconComponent }> = {
  queued: { label: 'Queued', color: 'warning', icon: PlayCircleIcon },
  running: { label: 'Running', color: 'primary', icon: PlayCircleIcon },
  succeeded: { label: 'Succeeded', color: 'success', icon: CheckCircleIcon },
  failed: { label: 'Failed', color: 'error', icon: ErrorOutlineIcon },
  cancelled: { label: 'Cancelled', color: 'default', icon: ErrorOutlineIcon },
};

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { notation: value >= 1000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value);
}

function formatDuration(ms: number): string {
  if (!ms) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

function DetailMetric({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Grid size={{ xs: 6, sm: 3 }}>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 700 }}>
        {value}
      </Typography>
    </Grid>
  );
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

function ExecutionDetailsDrawer({ execution, onClose, onStop }: { execution: DifyExecution | null; onClose: () => void; onStop: (id: string) => Promise<void> }) {
  const [tab, setTab] = React.useState<'overview' | 'trace'>('overview');
  const [stopping, setStopping] = React.useState(false);

  React.useEffect(() => setTab('overview'), [execution?.executionId]);

  if (!execution) return null;

  const config = STATUS_CONFIG[execution.status];

  return (
    <Drawer anchor="right" open={Boolean(execution)} onClose={onClose}>
      <Box sx={{ width: { xs: '100vw', sm: 480 }, p: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 2 }}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <config.icon fontSize="small" color={config.color === 'default' ? undefined : config.color} />
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                {execution.appName || execution.appId}
              </Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {execution.executionId}
            </Typography>
          </Box>
          <IconButton size="small" onClick={onClose}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>

        <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
          <Chip size="small" label={config.label} color={config.color} />
          {execution.status === 'running' && (
            <Chip
              size="small"
              icon={<StopCircleIcon sx={{ fontSize: 14 }} />}
              label={stopping ? 'Stopping…' : 'Stop'}
              onClick={() => {
                setStopping(true);
                void onStop(execution.executionId).finally(() => setStopping(false));
              }}
              disabled={stopping}
              color="error"
              variant="outlined"
            />
          )}
        </Stack>

        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
          <Tab value="overview" label="Overview" />
          <Tab value="trace" label="Trace" />
        </Tabs>

        {tab === 'overview' && (
          <Stack spacing={2}>
            {execution.errorMessage && <Alert severity="error">{execution.errorMessage}</Alert>}
            <Grid container spacing={1}>
              <DetailMetric label="Latency" value={formatDuration(execution.durationMs)} />
              <DetailMetric label="Tokens" value={formatNumber(execution.totalTokens)} />
              <DetailMetric label="Cost" value={`$${execution.estimatedCost.toFixed(5)}`} />
              <DetailMetric label="Steps" value={execution.steps.length} />
            </Grid>
            <Divider />
            <MetadataRow label="Application" value={execution.appName || execution.appId} />
            <MetadataRow label="Triggered By" value={execution.triggeredBy} />
            <MetadataRow label="Started" value={new Date(execution.startedAt).toLocaleString()} />
            <MetadataRow label="Completed" value={execution.completedAt ? new Date(execution.completedAt).toLocaleString() : 'Running'} />
            <MetadataRow label="Model" value={execution.model || '—'} />
            <MetadataRow label="Actor" value={execution.actor || '—'} />
            {execution.query && (
              <>
                <Divider />
                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                  QUERY
                </Typography>
                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                  {execution.query}
                </Typography>
              </>
            )}
            {execution.output && (
              <>
                <Divider />
                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                  OUTPUT
                </Typography>
                <Box component="pre" sx={{ p: 1.5, borderRadius: 1, bgcolor: 'action.hover', overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'monospace', fontSize: 12, maxHeight: 300 }}>
                  {execution.output}
                </Box>
              </>
            )}
          </Stack>
        )}

        {tab === 'trace' &&
          (execution.steps.length === 0 ? (
            <EmptyState icon={PlayCircleIcon} title="No trace available" description="This execution did not return node-level trace information." dense />
          ) : (
            <Stack spacing={1}>
              {execution.steps.map((step, i) => (
                <Accordion key={step.id ?? i} disableGutters>
                  <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ width: '100%' }}>
                      <Chip size="small" label={i + 1} />
                      <Typography sx={{ fontWeight: 600 }}>{step.name}</Typography>
                      <Box sx={{ flex: 1 }} />
                      {step.latency !== undefined && (
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {formatDuration(step.latency)}
                        </Typography>
                      )}
                    </Stack>
                  </AccordionSummary>
                  <AccordionDetails>
                    <Stack spacing={1.5}>
                      {step.error && <Alert severity="error">{step.error}</Alert>}
                      <Typography variant="caption" sx={{ fontWeight: 700 }}>
                        INPUT
                      </Typography>
                      <Box component="pre" sx={{ p: 1, borderRadius: 1, bgcolor: 'action.hover', fontSize: 11, overflow: 'auto', fontFamily: 'monospace' }}>
                        {JSON.stringify(step.input, null, 2)}
                      </Box>
                      <Typography variant="caption" sx={{ fontWeight: 700 }}>
                        OUTPUT
                      </Typography>
                      <Box component="pre" sx={{ p: 1, borderRadius: 1, bgcolor: 'action.hover', fontSize: 11, overflow: 'auto', fontFamily: 'monospace' }}>
                        {JSON.stringify(step.output, null, 2)}
                      </Box>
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

export default function DifyExecutions({ executions, loading = false, onStop }: DifyExecutionsProps) {
  const [statusFilter, setStatusFilter] = React.useState<DifyExecutionStatus | 'all'>('all');
  const [search, setSearch] = React.useState('');
  const [selected, setSelected] = React.useState<DifyExecution | null>(null);

  const filtered = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    return executions.filter((e) => {
      const matchesStatus = statusFilter === 'all' || e.status === statusFilter;
      const matchesSearch = !needle || e.appName.toLowerCase().includes(needle) || e.executionId.toLowerCase().includes(needle);
      return matchesStatus && matchesSearch;
    });
  }, [executions, statusFilter, search]);

  const summary = React.useMemo(() => {
    const completed = executions.filter((e) => e.status === 'succeeded' || e.status === 'failed');
    const avgLatency = completed.length ? completed.reduce((sum, e) => sum + e.durationMs, 0) / completed.length : 0;
    const totalTokens = executions.reduce((sum, e) => sum + e.totalTokens, 0);
    const successRate = completed.length ? (completed.filter((e) => e.status === 'succeeded').length / completed.length) * 100 : 0;
    return { total: executions.length, avgLatency, totalTokens, successRate };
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
                {formatNumber(summary.total)}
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
                Avg Latency
              </Typography>
              <Typography variant="h5" sx={{ fontWeight: 750 }}>
                {formatDuration(summary.avgLatency)}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Card>
            <CardContent>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Total Tokens
              </Typography>
              <Typography variant="h5" sx={{ fontWeight: 750 }}>
                {formatNumber(summary.totalTokens)}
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
            placeholder="Search by application or execution id…"
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} /></InputAdornment> } }}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <TextField select fullWidth size="small" label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as DifyExecutionStatus | 'all')}>
            <MenuItem value="all">All statuses</MenuItem>
            {(Object.keys(STATUS_CONFIG) as DifyExecutionStatus[]).map((s) => (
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
              description={executions.length === 0 ? 'Run an application from the Studio tab to see activity here.' : 'Try a different search term or status filter.'}
            />
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={1}>
          {filtered.map((execution) => {
            const config = STATUS_CONFIG[execution.status];
            return (
              <Card key={execution.executionId} variant="outlined" sx={{ cursor: 'pointer', '&:hover': { borderColor: 'primary.main' } }} onClick={() => setSelected(execution)}>
                <CardContent sx={{ py: 1.5 }}>
                  <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1}>
                    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                      <config.icon fontSize="small" color={config.color === 'default' ? undefined : config.color} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                          {execution.appName || execution.appId}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {new Date(execution.startedAt).toLocaleString()}
                        </Typography>
                      </Box>
                    </Stack>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Chip size="small" label={config.label} color={config.color} variant="outlined" />
                      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                        {formatDuration(execution.durationMs)}
                      </Typography>
                      <Chip size="small" label={`${formatNumber(execution.totalTokens)} tokens`} />
                    </Stack>
                  </Stack>
                </CardContent>
              </Card>
            );
          })}
        </Stack>
      )}

      <ExecutionDetailsDrawer execution={selected} onClose={() => setSelected(null)} onStop={onStop} />
    </Stack>
  );
}
