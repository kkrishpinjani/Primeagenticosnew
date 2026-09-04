'use client';

/**
 * Embedded n8n Workflow Automation Studio — workflow catalogue (Sprint 21).
 *
 * Browse, search, filter, run and manage real n8n workflows without leaving
 * AgenticOS. "New Workflow" creates a real, empty workflow shell in n8n
 * (n8n's REST API genuinely supports this, unlike Dify's app-only Service
 * API) — building its nodes still happens in the n8n console, opened
 * directly from each card, since that is n8n's real authoring surface.
 */

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AddIcon from '@mui/icons-material/Add';
import ArticleIcon from '@mui/icons-material/Article';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PowerSettingsNewIcon from '@mui/icons-material/PowerSettingsNew';
import SearchIcon from '@mui/icons-material/Search';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import type { N8nWorkflow } from '@/types/n8n';

interface N8nWorkflowCatalogProps {
  workflows: N8nWorkflow[];
  loading?: boolean;
  connected: boolean;
  selectedWorkflow: N8nWorkflow | null;
  consoleUrl: string;
  onSelect: (workflow: N8nWorkflow | null) => void;
  onCreate: (payload: { name: string }) => Promise<N8nWorkflow>;
  onActivate: (workflowId: string) => Promise<N8nWorkflow>;
  onDeactivate: (workflowId: string) => Promise<N8nWorkflow>;
  onDelete: (workflowId: string) => Promise<void>;
  onRun: (workflow: N8nWorkflow) => void;
  onViewLogs: (workflow: N8nWorkflow) => void;
}

const STATUS_COLOR: Record<N8nWorkflow['status'], 'default' | 'success' | 'warning' | 'error' | 'primary'> = {
  active: 'success',
  inactive: 'default',
  running: 'primary',
  success: 'success',
  failed: 'error',
  waiting: 'warning',
  cancelled: 'default',
  unknown: 'default',
};

function formatRelative(value: string | null): string {
  if (!value) return 'Never';
  const diffMs = Date.now() - new Date(value).getTime();
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function triggerLabel(workflow: N8nWorkflow): string {
  if (!workflow.trigger) return 'No trigger configured';
  switch (workflow.trigger.type) {
    case 'webhook':
      return `Webhook · ${workflow.trigger.webhookPath || 'unnamed path'}`;
    case 'schedule':
      return 'Scheduled';
    case 'manual':
      return 'Manual';
    case 'chat':
      return 'Chat trigger';
    default:
      return workflow.trigger.type;
  }
}

export default function N8nWorkflowCatalog({
  workflows,
  loading = false,
  connected,
  selectedWorkflow,
  consoleUrl,
  onSelect,
  onCreate,
  onActivate,
  onDeactivate,
  onDelete,
  onRun,
  onViewLogs,
}: N8nWorkflowCatalogProps) {
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'all' | 'active' | 'inactive'>('all');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [actionLoading, setActionLoading] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<N8nWorkflow | null>(null);
  const [menuAnchor, setMenuAnchor] = React.useState<HTMLElement | null>(null);
  const [menuWorkflow, setMenuWorkflow] = React.useState<N8nWorkflow | null>(null);

  const filtered = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    return workflows.filter((workflow) => {
      const matchesSearch =
        !needle ||
        workflow.name.toLowerCase().includes(needle) ||
        workflow.tags.some((t) => t.name.toLowerCase().includes(needle));
      const matchesStatus = statusFilter === 'all' || (statusFilter === 'active' ? workflow.active : !workflow.active);
      return matchesSearch && matchesStatus;
    });
  }, [workflows, search, statusFilter]);

  const handleCreate = async () => {
    if (!name.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const created = await onCreate({ name: name.trim() });
      setCreateOpen(false);
      setName('');
      onSelect(created);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create that workflow.');
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = async (workflow: N8nWorkflow) => {
    setActionLoading(workflow.id);
    try {
      const updated = workflow.active ? await onDeactivate(workflow.id) : await onActivate(workflow.id);
      onSelect(updated);
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionLoading(deleteTarget.id);
    try {
      await onDelete(deleteTarget.id);
      if (selectedWorkflow?.id === deleteTarget.id) onSelect(null);
      setDeleteTarget(null);
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            Workflows
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Real n8n workflows on the connected instance — run, activate and monitor them from inside AgenticOS.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} disabled={!connected} onClick={() => setCreateOpen(true)}>
          New Workflow
        </Button>
      </Box>

      {!connected && (
        <Alert severity="info" variant="outlined">
          n8n is not connected. Connect it from Governance → Connection to browse and run real workflows.
        </Alert>
      )}

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 8 }}>
          <TextField
            fullWidth
            size="small"
            value={search}
            placeholder="Search workflows, tags…"
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} /></InputAdornment> } }}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <TextField fullWidth select size="small" label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
            <MenuItem value="all">All statuses</MenuItem>
            <MenuItem value="active">Active</MenuItem>
            <MenuItem value="inactive">Inactive</MenuItem>
          </TextField>
        </Grid>
      </Grid>

      {loading ? (
        <Grid container spacing={2.5}>
          {Array.from({ length: 3 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Skeleton variant="rounded" height={210} />
            </Grid>
          ))}
        </Grid>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AccountTreeIcon}
              title={workflows.length === 0 ? 'No n8n workflows yet' : 'No matching workflows'}
              description={
                workflows.length === 0
                  ? connected
                    ? 'Create a workflow, or build one directly in the n8n console.'
                    : 'Connect n8n from Governance to see real workflows here.'
                  : 'Try a different search term or clear the status filter.'
              }
              action={workflows.length === 0 && connected ? { label: 'New Workflow', onClick: () => setCreateOpen(true) } : undefined}
            />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2.5}>
          {filtered.map((workflow, i) => (
            <Grid key={workflow.id} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Card
                component={motion.div}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: Math.min(i * 0.04, 0.3) }}
                whileHover={{ y: -3 }}
                sx={(t) => ({
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  border: 1,
                  borderColor: workflow.id === selectedWorkflow?.id ? 'primary.main' : t.vars.palette.divider,
                  '&:hover': { borderColor: 'primary.main' },
                })}
              >
                <CardActionArea onClick={() => onSelect(workflow)} sx={{ flex: 1 }}>
                  <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 1, height: '100%' }}>
                    <Stack direction="row" spacing={1.5} alignItems="flex-start">
                      <Box
                        sx={(t) => ({
                          width: 40, height: 40, flexShrink: 0, borderRadius: 2, display: 'grid', placeItems: 'center',
                          color: t.vars.palette.primary.main, bgcolor: `rgba(${t.vars.palette.primary.mainChannel} / 0.12)`,
                        })}
                      >
                        <AccountTreeIcon sx={{ fontSize: 20 }} />
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
                          {workflow.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
                          {triggerLabel(workflow)}
                        </Typography>
                      </Box>
                      <Chip size="small" color={STATUS_COLOR[workflow.status]} label={workflow.active ? 'Active' : 'Inactive'} />
                    </Stack>

                    <Stack spacing={0.5} sx={{ mt: 0.5 }}>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          Last Run
                        </Typography>
                        <Typography variant="caption" sx={{ fontWeight: 600 }}>
                          {formatRelative(workflow.lastExecutionAt)}
                        </Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          Success Rate
                        </Typography>
                        <Typography variant="caption" sx={{ fontWeight: 600 }}>
                          {workflow.executionCount ? `${workflow.successRate.toFixed(1)}%` : '—'}
                        </Typography>
                      </Stack>
                    </Stack>
                  </CardContent>
                </CardActionArea>

                <Divider />
                <CardContent sx={{ pt: 1, pb: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  <Tooltip title="Run this workflow">
                    <span>
                      <IconButton size="small" disabled={!workflow.active} onClick={() => onRun(workflow)}>
                        <PlayArrowIcon fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Tooltip title="Edit in n8n console">
                    <IconButton size="small" component="a" href={`${consoleUrl}/workflow/${workflow.id}`} target="_blank" rel="noopener noreferrer">
                      <EditIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="View execution logs">
                    <IconButton size="small" onClick={() => onViewLogs(workflow)}>
                      <ArticleIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Box sx={{ flex: 1 }} />
                  <IconButton
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuAnchor(e.currentTarget);
                      setMenuWorkflow(workflow);
                    }}
                  >
                    <MoreVertIcon fontSize="small" />
                  </IconButton>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
        <MenuItem
          disabled={!menuWorkflow || actionLoading === menuWorkflow?.id}
          onClick={() => {
            if (menuWorkflow) void toggleActive(menuWorkflow);
            setMenuAnchor(null);
          }}
        >
          <PowerSettingsNewIcon fontSize="small" style={{ marginRight: 8 }} />
          {menuWorkflow?.active ? 'Deactivate' : 'Activate'}
        </MenuItem>
        <MenuItem
          component="a"
          href={menuWorkflow ? `${consoleUrl}/workflow/${menuWorkflow.id}` : undefined}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setMenuAnchor(null)}
        >
          <OpenInNewIcon fontSize="small" style={{ marginRight: 8 }} /> Open in n8n Console
        </MenuItem>
        <MenuItem
          sx={{ color: 'error.main' }}
          onClick={() => {
            setDeleteTarget(menuWorkflow);
            setMenuAnchor(null);
          }}
        >
          <DeleteOutlineIcon fontSize="small" style={{ marginRight: 8 }} /> Delete Workflow
        </MenuItem>
      </Menu>

      {/* ============================================================ Create */}
      <Dialog open={createOpen} onClose={() => !creating && setCreateOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>New Workflow</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info" variant="outlined">
              This creates a real, empty workflow on the connected n8n instance. Add its nodes and triggers in the n8n console — opened
              directly from its card once created.
            </Alert>
            {createError && <Alert severity="error">{createError}</Alert>}
            <TextField label="Workflow Name" fullWidth value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)} disabled={creating}>
            Cancel
          </Button>
          <Button variant="contained" onClick={() => void handleCreate()} disabled={creating || !name.trim()}>
            {creating ? 'Creating…' : 'Create'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ============================================================= Delete */}
      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)}>
        <DialogTitle>Delete workflow?</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            This permanently deletes <strong>{deleteTarget?.name}</strong> from the connected n8n instance. This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void handleDelete()} disabled={actionLoading === deleteTarget?.id}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
