'use client';

/**
 * Audit trail: search, filter, time-range selection and CSV export, plus the
 * authentication record on its own tab.
 *
 * Login history sits here rather than under Security because it is the same
 * question — "who did what, when, from where" — asked of sign-ins instead of
 * administrative actions. The Security console keeps the failed-login *count*
 * as a posture indicator; the per-attempt record belongs with the audit trail.
 *
 * Filtering runs on the server, not over the rows already fetched. A client
 * filter would silently search only the most recent page and quietly miss
 * older matches — exactly the wrong failure mode for an audit tool.
 *
 * The search box is debounced so typing does not fire a request per keystroke.
 */

import * as React from 'react';
import {
  Box,
  Button,
  Chip,
  Collapse,
  Divider,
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
import DownloadIcon from '@mui/icons-material/Download';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import HistoryIcon from '@mui/icons-material/History';
import LoginIcon from '@mui/icons-material/LoginOutlined';
import SearchIcon from '@mui/icons-material/Search';
import { useSnackbar } from 'notistack';

import AdminTable, { Cell, HeadCell, Row } from '@/components/admin/AdminTable';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import { MONO_STACK } from '@/theme/theme';
import type { AuditLog, AuditQuery, LoginHistory } from '@/types/admin';

const RANGES = [
  { label: 'Last hour', hours: 1 },
  { label: 'Last 24 hours', hours: 24 },
  { label: 'Last 7 days', hours: 24 * 7 },
  { label: 'Last 30 days', hours: 24 * 30 },
  { label: 'All time', hours: 0 },
];

const OUTCOME_COLOR: Record<string, 'success' | 'error' | 'warning'> = {
  success: 'success',
  denied: 'error',
  rejected: 'warning',
  failed: 'error',
};

function timestamp(iso: string): string {
  const date = new Date(iso);
  return `${date.toLocaleDateString()} ${date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })}`;
}

function relative(iso?: string | null): string {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

/** One expandable row; the JSON detail is only rendered once opened. */
function AuditRow({ log }: { log: AuditLog }) {
  const [open, setOpen] = React.useState(false);
  const hasDetail = Object.keys(log.details ?? {}).length > 0;

  return (
    <>
      <Row>
        <Cell nowrap>
          <Typography variant="caption" sx={{ fontFamily: MONO_STACK }}>
            {timestamp(log.timestamp)}
          </Typography>
        </Cell>
        <Cell bold>{log.actor}</Cell>
        <Cell nowrap>
          <Typography variant="caption" sx={{ fontFamily: MONO_STACK }}>
            {log.action}
          </Typography>
        </Cell>
        <Cell>
          <Chip size="small" variant="outlined" label={log.resource || '—'} />
        </Cell>
        <Cell>
          <Typography variant="caption" sx={{ fontFamily: MONO_STACK, wordBreak: 'break-all' }}>
            {log.resourceId || '—'}
          </Typography>
        </Cell>
        <Cell>
          <Chip
            size="small"
            color={OUTCOME_COLOR[log.outcome] ?? 'default'}
            label={log.outcome || 'success'}
          />
        </Cell>
        <Cell nowrap>{log.ipAddress || '—'}</Cell>
        <Cell align="right">
          {hasDetail && (
            <Tooltip title={open ? 'Hide detail' : 'Show detail'}>
              <IconButton size="small" onClick={() => setOpen((v) => !v)}>
                <ExpandMoreIcon
                  fontSize="small"
                  sx={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }}
                />
              </IconButton>
            </Tooltip>
          )}
        </Cell>
      </Row>

      {hasDetail && open && (
        <Box component="tr">
          <Box component="td" colSpan={8} sx={{ p: 0 }}>
            <Collapse in={open}>
              <Box
                sx={(t) => ({
                  p: 2,
                  bgcolor: t.vars.palette.agentic.surfaceHover,
                  borderBottom: 1,
                  borderColor: t.vars.palette.divider,
                })}
              >
                <Typography
                  component="pre"
                  variant="caption"
                  sx={{
                    fontFamily: MONO_STACK,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    m: 0,
                  }}
                >
                  {JSON.stringify(log.details, null, 2)}
                </Typography>
              </Box>
            </Collapse>
          </Box>
        </Box>
      )}
    </>
  );
}

interface Props {
  logs: AuditLog[];
  resources: string[];
  loginHistory: LoginHistory[];
  loading: boolean;
  onQuery: (query: AuditQuery) => Promise<void>;
  onExport: (query: AuditQuery) => Promise<void>;
}

export default function AuditLogs({
  logs,
  resources,
  loginHistory,
  loading,
  onQuery,
  onExport,
}: Props) {
  const { enqueueSnackbar } = useSnackbar();

  const [tab, setTab] = React.useState(0);
  const [search, setSearch] = React.useState('');
  const [resource, setResource] = React.useState('All');
  const [outcome, setOutcome] = React.useState('All');
  const [rangeHours, setRangeHours] = React.useState(24 * 7);
  const [querying, setQuerying] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);

  const query = React.useMemo<AuditQuery>(() => {
    const built: AuditQuery = { limit: 500 };
    if (search.trim()) built.q = search.trim();
    if (resource !== 'All') built.resource = resource;
    if (outcome !== 'All') built.outcome = outcome;
    if (rangeHours > 0) {
      built.start = new Date(Date.now() - rangeHours * 3_600_000).toISOString();
    }
    return built;
  }, [search, resource, outcome, rangeHours]);

  // Debounced so typing does not fire a request per keystroke. The first render
  // is skipped: the hook has already loaded an unfiltered page.
  const first = React.useRef(true);
  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => {
      setQuerying(true);
      void onQuery(query)
        .catch((err: unknown) =>
          enqueueSnackbar(err instanceof Error ? err.message : 'Could not load the audit trail', {
            variant: 'error',
          }),
        )
        .finally(() => setQuerying(false));
    }, 350);
    return () => clearTimeout(timer);
  }, [query, onQuery, enqueueSnackbar]);

  const runExport = async () => {
    setExporting(true);
    try {
      await onExport(query);
      enqueueSnackbar('Audit export downloaded', { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Export failed', { variant: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const filtered = search || resource !== 'All' || outcome !== 'All' || rangeHours !== 24 * 7;

  const failedLogins = loginHistory.filter((entry) => !entry.success).length;

  return (
    <PanelCard
      title="Audit Logs"
      subtitle={
        tab === 0
          ? `${logs.length} entr${logs.length === 1 ? 'y' : 'ies'}${querying ? ' · filtering…' : ''}`
          : `${loginHistory.length} sign-in attempt${loginHistory.length === 1 ? '' : 's'} · ${failedLogins} failed`
      }
      action={
        tab === 0 && (
          <Button
            size="small"
            variant="outlined"
            startIcon={<DownloadIcon />}
            disabled={exporting || loading || logs.length === 0}
            onClick={runExport}
          >
            Export CSV
          </Button>
        )
      }
      flush
    >
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 1, mb: 1 }}>
        <Tab icon={<HistoryIcon />} iconPosition="start" label="Activity trail" />
        <Tab icon={<LoginIcon />} iconPosition="start" label="Login history" />
      </Tabs>
      <Divider sx={{ mb: 2 }} />

      {tab === 1 &&
        (loading ? (
          <Box sx={{ p: 1.5 }}>
            <Skeleton variant="rounded" height={260} />
          </Box>
        ) : loginHistory.length === 0 ? (
          <EmptyState
            icon={LoginIcon}
            title="No sign-in attempts recorded"
            description="Every attempt is recorded here, successful or not — including ones against addresses that do not exist."
            dense
          />
        ) : (
          <AdminTable
            minWidth={760}
            head={
              <>
                <HeadCell>When</HeadCell>
                <HeadCell>Email</HeadCell>
                <HeadCell>IP address</HeadCell>
                <HeadCell>Location</HeadCell>
                <HeadCell>Result</HeadCell>
                <HeadCell>Reason</HeadCell>
              </>
            }
          >
            {loginHistory.map((entry) => (
              <Row key={entry.loginId}>
                <Cell nowrap>
                  <Tooltip title={timestamp(entry.timestamp)}>
                    <span>{relative(entry.timestamp)}</span>
                  </Tooltip>
                </Cell>
                <Cell bold>{entry.email || '—'}</Cell>
                <Cell nowrap>
                  <Typography variant="caption" sx={{ fontFamily: MONO_STACK }}>
                    {entry.ipAddress || '—'}
                  </Typography>
                </Cell>
                <Cell>
                  {entry.location ?? (
                    <Tooltip title="No geo-IP provider is configured, so location is not resolved">
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        not resolved
                      </Typography>
                    </Tooltip>
                  )}
                </Cell>
                <Cell>
                  <Chip
                    size="small"
                    color={entry.success ? 'success' : 'error'}
                    label={entry.success ? 'Success' : 'Failed'}
                  />
                </Cell>
                <Cell>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {entry.reason ?? '—'}
                  </Typography>
                </Cell>
              </Row>
            ))}
          </AdminTable>
        ))}

      <Stack spacing={2} sx={{ display: tab === 0 ? 'flex' : 'none' }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ px: 1 }}>
          <TextField
            size="small"
            fullWidth
            placeholder="Search actor, action, resource or detail…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
          />
          <TextField
            select
            size="small"
            label="Resource"
            value={resource}
            onChange={(e) => setResource(e.target.value)}
            sx={{ minWidth: 150 }}
          >
            <MenuItem value="All">All resources</MenuItem>
            {resources.map((item) => (
              <MenuItem key={item} value={item}>
                {item}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="Outcome"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            sx={{ minWidth: 140 }}
          >
            <MenuItem value="All">All outcomes</MenuItem>
            <MenuItem value="success">Success</MenuItem>
            <MenuItem value="denied">Denied</MenuItem>
            <MenuItem value="rejected">Rejected</MenuItem>
          </TextField>
          <TextField
            select
            size="small"
            label="Period"
            value={rangeHours}
            onChange={(e) => setRangeHours(Number(e.target.value))}
            sx={{ minWidth: 160 }}
          >
            {RANGES.map((range) => (
              <MenuItem key={range.label} value={range.hours}>
                {range.label}
              </MenuItem>
            ))}
          </TextField>
        </Stack>

        {loading ? (
          <Box sx={{ p: 1.5 }}>
            <Skeleton variant="rounded" height={300} />
          </Box>
        ) : logs.length === 0 ? (
          <EmptyState
            icon={HistoryIcon}
            title={filtered ? 'No entries match these filters' : 'No audit activity yet'}
            description={
              filtered
                ? 'Widen the time range or clear the filters.'
                : 'Administrative actions are recorded here as they happen.'
            }
            action={
              filtered
                ? {
                    label: 'Clear filters',
                    onClick: () => {
                      setSearch('');
                      setResource('All');
                      setOutcome('All');
                      setRangeHours(24 * 7);
                    },
                  }
                : undefined
            }
            dense
          />
        ) : (
          <AdminTable
            minWidth={960}
            head={
              <>
                <HeadCell>Timestamp</HeadCell>
                <HeadCell>Actor</HeadCell>
                <HeadCell>Action</HeadCell>
                <HeadCell>Resource</HeadCell>
                <HeadCell>Resource ID</HeadCell>
                <HeadCell>Outcome</HeadCell>
                <HeadCell>IP address</HeadCell>
                <HeadCell width={44} />
              </>
            }
          >
            {logs.map((log) => (
              <AuditRow key={log.auditId} log={log} />
            ))}
          </AdminTable>
        )}
      </Stack>
    </PanelCard>
  );
}
