'use client';

/**
 * Embedded Dify AI Application Studio — application catalog (Sprint 20).
 *
 * "Connect Application" registers a real, already-existing Dify application
 * (Cloud or self-hosted) by its Service API base URL and key — Dify's public
 * API has no endpoint to author a brand-new app, only to invoke one that
 * already exists (see `types/dify.ts`). The base URL / API key are verified
 * live by the backend before the connection is stored.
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
import AddIcon from '@mui/icons-material/Add';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import HubIcon from '@mui/icons-material/Hub';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import PublishIcon from '@mui/icons-material/Publish';
import SearchIcon from '@mui/icons-material/Search';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import type { DifyApp, DifyAppConnectPayload, DifyAppMode } from '@/types/dify';

interface DifyAppCatalogProps {
  apps: DifyApp[];
  loading?: boolean;
  selectedApp: DifyApp | null;
  onSelect: (app: DifyApp | null) => void;
  onConnect: (payload: DifyAppConnectPayload) => Promise<DifyApp>;
  onPublish: (appId: string) => Promise<DifyApp>;
  onDisable: (appId: string) => Promise<DifyApp>;
  onDelete: (appId: string) => Promise<void>;
}

const MODES: Array<{ value: DifyAppMode; label: string }> = [
  { value: 'chat', label: 'Chat' },
  { value: 'agent', label: 'Agent' },
  { value: 'advanced-chat', label: 'Advanced Chat' },
  { value: 'completion', label: 'Completion' },
  { value: 'workflow', label: 'Workflow' },
];

const STATUS_COLOR: Record<DifyApp['status'], 'default' | 'success' | 'warning' | 'error'> = {
  published: 'success',
  draft: 'warning',
  disabled: 'error',
  archived: 'default',
};

const EMPTY_FORM: DifyAppConnectPayload = {
  name: '',
  description: '',
  mode: 'chat',
  visibility: 'private',
  baseUrl: 'https://api.dify.ai/v1',
  apiKey: '',
  tags: [],
};

export default function DifyAppCatalog({ apps, loading = false, selectedApp, onSelect, onConnect, onPublish, onDisable, onDelete }: DifyAppCatalogProps) {
  const [search, setSearch] = React.useState('');
  const [modeFilter, setModeFilter] = React.useState<DifyAppMode | 'All'>('All');
  const [connectOpen, setConnectOpen] = React.useState(false);
  const [form, setForm] = React.useState<DifyAppConnectPayload>(EMPTY_FORM);
  const [connecting, setConnecting] = React.useState(false);
  const [connectError, setConnectError] = React.useState<string | null>(null);
  const [actionLoading, setActionLoading] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<DifyApp | null>(null);
  const [menuAnchor, setMenuAnchor] = React.useState<HTMLElement | null>(null);
  const [menuApp, setMenuApp] = React.useState<DifyApp | null>(null);

  const filteredApps = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    return apps.filter((app) => {
      const matchesSearch =
        !needle || app.name.toLowerCase().includes(needle) || app.description.toLowerCase().includes(needle) || app.tags.some((t) => t.toLowerCase().includes(needle));
      const matchesMode = modeFilter === 'All' || app.mode === modeFilter;
      return matchesSearch && matchesMode;
    });
  }, [apps, search, modeFilter]);

  const handleConnect = async () => {
    if (!form.name.trim() || !form.baseUrl.trim() || !form.apiKey.trim()) return;
    setConnecting(true);
    setConnectError(null);
    try {
      const created = await onConnect({ ...form, name: form.name.trim() });
      setConnectOpen(false);
      setForm(EMPTY_FORM);
      onSelect(created);
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : 'Could not connect to that Dify application.');
    } finally {
      setConnecting(false);
    }
  };

  const withAction = async (appId: string, action: (id: string) => Promise<DifyApp>) => {
    setActionLoading(appId);
    try {
      const updated = await action(appId);
      onSelect(updated);
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionLoading(deleteTarget.appId);
    try {
      await onDelete(deleteTarget.appId);
      if (selectedApp?.appId === deleteTarget.appId) onSelect(null);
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
            Applications
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Real connections to Dify Cloud or a self-hosted instance — invoked through AgenticOS, governed by AgenticOS.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setConnectOpen(true)}>
          Connect Application
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 8 }}>
          <TextField
            fullWidth
            size="small"
            value={search}
            placeholder="Search applications, tags, descriptions…"
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} /></InputAdornment> } }}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <TextField fullWidth select size="small" label="Mode" value={modeFilter} onChange={(e) => setModeFilter(e.target.value as DifyAppMode | 'All')}>
            <MenuItem value="All">All modes</MenuItem>
            {MODES.map((m) => (
              <MenuItem key={m.value} value={m.value}>
                {m.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
      </Grid>

      {loading ? (
        <Grid container spacing={2.5}>
          {Array.from({ length: 3 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Skeleton variant="rounded" height={190} />
            </Grid>
          ))}
        </Grid>
      ) : filteredApps.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AutoAwesomeIcon}
              title={apps.length === 0 ? 'No Dify applications connected' : 'No matching applications'}
              description={
                apps.length === 0
                  ? 'Connect a real Dify application — Cloud or self-hosted — to start invoking it from inside AgenticOS.'
                  : 'Try a different search term or clear the mode filter.'
              }
              action={apps.length === 0 ? { label: 'Connect Application', onClick: () => setConnectOpen(true) } : undefined}
            />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2.5}>
          {filteredApps.map((app, i) => (
            <Grid key={app.appId} size={{ xs: 12, sm: 6, lg: 4 }}>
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
                  borderColor: app.appId === selectedApp?.appId ? 'primary.main' : t.vars.palette.divider,
                  '&:hover': { borderColor: 'primary.main' },
                })}
              >
                <CardActionArea onClick={() => onSelect(app)} sx={{ flex: 1 }}>
                  <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, height: '100%' }}>
                    <Stack direction="row" spacing={1.5} alignItems="flex-start">
                      <Box
                        sx={(t) => ({
                          width: 40,
                          height: 40,
                          flexShrink: 0,
                          borderRadius: 2,
                          display: 'grid',
                          placeItems: 'center',
                          color: t.vars.palette.primary.main,
                          bgcolor: `rgba(${t.vars.palette.primary.mainChannel} / 0.12)`,
                        })}
                      >
                        {app.icon ? <Typography>{app.icon}</Typography> : <AutoAwesomeIcon sx={{ fontSize: 20 }} />}
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
                          {app.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
                          {app.mode}
                        </Typography>
                      </Box>
                      <Chip size="small" color={STATUS_COLOR[app.status]} label={app.status} />
                    </Stack>

                    <Typography
                      variant="body2"
                      sx={{ color: 'text.secondary', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: 40 }}
                    >
                      {app.description || 'No description provided.'}
                    </Typography>

                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        {app.totalExecutions.toLocaleString()} executions
                      </Typography>
                      <Box sx={{ flex: 1 }} />
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        {Math.round(app.averageLatencyMs)} ms avg
                      </Typography>
                    </Stack>
                  </CardContent>
                </CardActionArea>

                <Divider />
                <CardContent sx={{ pt: 1, pb: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Tooltip title={app.baseUrl}>
                    <Chip size="small" icon={<HubIcon sx={{ fontSize: 14 }} />} label="Real connection" variant="outlined" />
                  </Tooltip>
                  <Box sx={{ flex: 1 }} />
                  <IconButton
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuAnchor(e.currentTarget);
                      setMenuApp(app);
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
          disabled={!menuApp || menuApp.status === 'published' || actionLoading === menuApp?.appId}
          onClick={() => {
            if (menuApp) void withAction(menuApp.appId, onPublish);
            setMenuAnchor(null);
          }}
        >
          <PublishIcon fontSize="small" style={{ marginRight: 8 }} /> Publish
        </MenuItem>
        <MenuItem
          disabled={!menuApp || menuApp.status === 'disabled' || actionLoading === menuApp?.appId}
          onClick={() => {
            if (menuApp) void withAction(menuApp.appId, onDisable);
            setMenuAnchor(null);
          }}
        >
          <VisibilityOffIcon fontSize="small" style={{ marginRight: 8 }} /> Disable
        </MenuItem>
        <MenuItem
          sx={{ color: 'error.main' }}
          onClick={() => {
            setDeleteTarget(menuApp);
            setMenuAnchor(null);
          }}
        >
          <DeleteOutlineIcon fontSize="small" style={{ marginRight: 8 }} /> Remove Connection
        </MenuItem>
      </Menu>

      {/* ============================================================ Connect */}
      <Dialog open={connectOpen} onClose={() => !connecting && setConnectOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Connect a Dify Application</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info" variant="outlined">
              Paste the Service API base URL and API key from an application you already created in Dify (Cloud or self-hosted, under API Access). AgenticOS
              verifies the connection live before saving it.
            </Alert>
            {connectError && <Alert severity="error">{connectError}</Alert>}
            <TextField label="Name" fullWidth value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
            <TextField label="Description" fullWidth multiline minRows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
            <TextField select label="Mode" fullWidth value={form.mode} onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value as DifyAppMode }))}>
              {MODES.map((m) => (
                <MenuItem key={m.value} value={m.value}>
                  {m.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Service API Base URL"
              fullWidth
              value={form.baseUrl}
              placeholder="https://api.dify.ai/v1"
              onChange={(e) => setForm((f) => ({ ...f, baseUrl: e.target.value }))}
              required
            />
            <TextField
              label="App API Key"
              fullWidth
              type="password"
              value={form.apiKey}
              placeholder="app-…"
              onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))}
              required
            />
            <TextField select label="Visibility" fullWidth value={form.visibility} onChange={(e) => setForm((f) => ({ ...f, visibility: e.target.value as DifyApp['visibility'] }))}>
              <MenuItem value="private">Private</MenuItem>
              <MenuItem value="team">Team</MenuItem>
              <MenuItem value="enterprise">Enterprise</MenuItem>
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConnectOpen(false)} disabled={connecting}>
            Cancel
          </Button>
          <Button variant="contained" onClick={() => void handleConnect()} disabled={connecting || !form.name.trim() || !form.baseUrl.trim() || !form.apiKey.trim()}>
            {connecting ? 'Verifying connection…' : 'Connect'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ============================================================= Delete */}
      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)}>
        <DialogTitle>Remove connection?</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            This removes AgenticOS&apos;s connection to <strong>{deleteTarget?.name}</strong> and its execution history. The application itself is not affected in
            Dify.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void handleDelete()} disabled={actionLoading === deleteTarget?.appId}>
            Remove
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
