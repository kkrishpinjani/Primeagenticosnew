'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  MenuItem,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import HubIcon from '@mui/icons-material/Hub';
import RefreshIcon from '@mui/icons-material/Refresh';
import SyncIcon from '@mui/icons-material/Sync';
import { motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import { mcpApi } from '@/services/platformApi';
import { MONO_STACK } from '@/theme/theme';
import type { MCPServer, MCPServerFormData, MCPStatus } from '@/types/platform';

const STATUS_COLOR: Record<MCPStatus, 'success' | 'default' | 'error'> = {
  Connected: 'success',
  Disconnected: 'default',
  Error: 'error',
};

const EMPTY: MCPServerFormData = {
  name: '',
  description: '',
  transport: 'http',
  url: '',
  command: '',
  authToken: '',
  enabled: true,
};

/**
 * Register Model Context Protocol servers and mirror their tools.
 *
 * Discovery writes each remote tool into the normal tool catalogue as
 * `mcp:<server>/<tool>`, so agents and workflow tool nodes can use them without
 * knowing MCP exists.
 */
export default function MCPServersPanel() {
  const { enqueueSnackbar } = useSnackbar();

  const [servers, setServers] = React.useState<MCPServer[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<MCPServer | null>(null);
  const [draft, setDraft] = React.useState<MCPServerFormData>(EMPTY);
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<MCPServer | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setServers(await mcpApi.list());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load MCP servers');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const openForm = (server: MCPServer | null) => {
    setEditing(server);
    setDraft(
      server
        ? {
            name: server.name,
            description: server.description,
            transport: server.transport,
            url: server.url,
            command: server.command,
            // Never pre-fill the secret; blank means "keep what is stored".
            authToken: '',
            enabled: server.enabled,
          }
        : EMPTY,
    );
    setFormOpen(true);
  };

  const save = async () => {
    if (draft.name.trim().length < 2) return;
    setSaving(true);
    try {
      if (editing) {
        await mcpApi.update(editing.serverId, draft);
        enqueueSnackbar('MCP server updated', { variant: 'success' });
      } else {
        await mcpApi.create(draft);
        enqueueSnackbar('MCP server registered', { variant: 'success' });
      }
      setFormOpen(false);
      setEditing(null);
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Save failed', {
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const discover = async (server: MCPServer) => {
    setBusyId(server.serverId);
    try {
      const result = await mcpApi.discover(server.serverId);
      enqueueSnackbar(
        `Discovered ${result.tools.length} tool(s) from ${server.name}`,
        { variant: 'success' },
      );
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Discovery failed', {
        variant: 'error',
      });
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const probe = async (server: MCPServer) => {
    setBusyId(server.serverId);
    try {
      const health = await mcpApi.health(server.serverId);
      enqueueSnackbar(
        health.available
          ? `${server.name} responded in ${health.latencyMs} ms`
          : `${server.name} is unreachable: ${health.error}`,
        { variant: health.available ? 'success' : 'error' },
      );
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await mcpApi.remove(deleting.serverId);
      enqueueSnackbar(`${deleting.name} removed`, { variant: 'success' });
      setDeleting(null);
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', {
        variant: 'error',
      });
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
      <Stack direction="row" alignItems="center" spacing={1.5}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Model Context Protocol servers lend their tools to this platform.
            Discovered tools appear in the catalogue as{' '}
            <Box component="span" sx={{ fontFamily: MONO_STACK, fontSize: '0.8em' }}>
              mcp:server/tool
            </Box>{' '}
            and can be bound to agents like any other tool.
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load} disabled={loading}>
          Refresh
        </Button>
        <Button startIcon={<AddIcon />} onClick={() => openForm(null)}>
          Add server
        </Button>
      </Stack>

      {loading ? (
        <Grid container spacing={2.5}>
          {Array.from({ length: 2 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, md: 6 }}>
              <Skeleton variant="rounded" height={210} />
            </Grid>
          ))}
        </Grid>
      ) : servers.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={HubIcon}
              title="No MCP servers registered"
              description="Point the platform at an MCP server to borrow its tools — they become available to every agent and workflow."
              action={{ label: 'Add server', onClick: () => openForm(null) }}
            />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2.5}>
          {servers.map((server, i) => (
            <Grid key={server.serverId} size={{ xs: 12, md: 6 }}>
              <Card
                component={motion.div}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: Math.min(i * 0.05, 0.3) }}
                sx={{ height: '100%' }}
              >
                <CardContent>
                  <Stack direction="row" spacing={1} alignItems="flex-start">
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
                          {server.name}
                        </Typography>
                        <Chip
                          size="small"
                          variant="outlined"
                          color={STATUS_COLOR[server.status]}
                          label={server.status}
                        />
                        {!server.enabled && (
                          <Chip size="small" variant="outlined" label="disabled" />
                        )}
                      </Stack>
                      <Typography
                        variant="caption"
                        sx={{ color: 'text.disabled', fontFamily: MONO_STACK }}
                      >
                        {server.url || server.command || '—'}
                      </Typography>
                    </Box>

                    <Stack direction="row" spacing={0.25}>
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={() => openForm(server)}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Remove server and its mirrored tools">
                        <IconButton size="small" color="error" onClick={() => setDeleting(server)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Stack>

                  {server.description && (
                    <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
                      {server.description}
                    </Typography>
                  )}

                  <Stack direction="row" spacing={0.75} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
                    <Chip size="small" variant="outlined" label={server.transport} />
                    <Chip size="small" variant="outlined" label={`${server.toolCount} tool(s)`} />
                    {server.hasAuthToken && (
                      <Chip size="small" variant="outlined" label="authenticated" />
                    )}
                  </Stack>

                  {server.lastError && (
                    <Alert severity="error" sx={{ mt: 1.5, py: 0.25 }}>
                      {server.lastError}
                    </Alert>
                  )}

                  {server.discoveredTools.length > 0 && (
                    <Stack direction="row" spacing={0.5} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
                      {server.discoveredTools.slice(0, 6).map((tool) => (
                        <Tooltip key={tool.name} title={tool.description || tool.name}>
                          <Chip size="small" label={tool.name} sx={{ opacity: 0.85 }} />
                        </Tooltip>
                      ))}
                      {server.discoveredTools.length > 6 && (
                        <Chip
                          size="small"
                          variant="outlined"
                          label={`+${server.discoveredTools.length - 6}`}
                        />
                      )}
                    </Stack>
                  )}

                  <Divider sx={{ my: 1.5 }} />

                  <Stack direction="row" spacing={1}>
                    <Button
                      fullWidth
                      size="small"
                      startIcon={<SyncIcon />}
                      disabled={busyId === server.serverId}
                      onClick={() => void discover(server)}
                    >
                      {busyId === server.serverId ? 'Working…' : 'Discover tools'}
                    </Button>
                    <Button
                      fullWidth
                      size="small"
                      variant="outlined"
                      disabled={busyId === server.serverId}
                      onClick={() => void probe(server)}
                    >
                      Test
                    </Button>
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      {/* Register / edit */}
      <Dialog
        open={formOpen}
        onClose={saving ? undefined : () => setFormOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle component="div">
          <Typography variant="h6">
            {editing ? 'Edit MCP server' : 'Register MCP server'}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Only the HTTP transport can be reached; stdio would require spawning a
            local process on request.
          </Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Name"
              value={draft.name}
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              helperText="Used as the tool prefix, e.g. mcp:filesystem/read"
              autoFocus
            />
            <TextField
              label="Description"
              multiline
              rows={2}
              value={draft.description}
              onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
            />
            <TextField
              select
              label="Transport"
              value={draft.transport}
              onChange={(e) =>
                setDraft((d) => ({ ...d, transport: e.target.value as 'http' | 'stdio' }))
              }
            >
              <MenuItem value="http">HTTP (JSON-RPC)</MenuItem>
              <MenuItem value="stdio">stdio — not reachable from the server</MenuItem>
            </TextField>

            {draft.transport === 'http' ? (
              <TextField
                label="URL"
                value={draft.url}
                onChange={(e) => setDraft((d) => ({ ...d, url: e.target.value }))}
                placeholder="http://127.0.0.1:8931/rpc"
                slotProps={{ input: { sx: { fontFamily: MONO_STACK, fontSize: '0.85rem' } } }}
              />
            ) : (
              <TextField
                label="Command"
                value={draft.command}
                onChange={(e) => setDraft((d) => ({ ...d, command: e.target.value }))}
                placeholder="npx -y @modelcontextprotocol/server-filesystem /data"
                slotProps={{ input: { sx: { fontFamily: MONO_STACK, fontSize: '0.85rem' } } }}
              />
            )}

            <TextField
              label="Auth token"
              type="password"
              value={draft.authToken}
              onChange={(e) => setDraft((d) => ({ ...d, authToken: e.target.value }))}
              helperText={
                editing
                  ? 'Leave blank to keep the stored token unchanged'
                  : 'Sent as a bearer token when present'
              }
            />

            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={draft.enabled}
                  onChange={(e) => setDraft((d) => ({ ...d, enabled: e.target.checked }))}
                />
              }
              label={<Typography variant="body2">Enabled</Typography>}
            />
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setFormOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || draft.name.trim().length < 2}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Register'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove MCP server"
        message={`Remove "${deleting?.name}"? Its mirrored tools are deleted from the catalogue; agents bound to them will lose those tools.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </Stack>
  );
}
