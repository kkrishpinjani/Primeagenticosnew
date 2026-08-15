'use client';

/**
 * MCP server registration and lifecycle (Sprint 7, file 5/10).
 *
 * Registers Model Context Protocol servers, controls their lifecycle, and shows
 * what each one exposes. Two things the UI is careful about, because both would
 * otherwise mislead:
 *
 * - **Start and stop are real.** Starting connects, negotiates capabilities and
 *   mirrors the server's tools into the platform catalogue; stopping withdraws
 *   them so no agent can route to a server that is out of service. The buttons
 *   are disabled when the action would be a no-op, rather than pretending to
 *   act on a server that is already in that state.
 * - **The auth token is write-only.** The field shows a placeholder for a
 *   configured server and sends nothing when left blank, so saving the form can
 *   never erase a stored credential.
 */

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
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
import EditIcon from '@mui/icons-material/EditOutlined';
import HubIcon from '@mui/icons-material/Hub';
import PlayIcon from '@mui/icons-material/PlayArrow';
import RestartIcon from '@mui/icons-material/RestartAlt';
import StopIcon from '@mui/icons-material/Stop';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';

import AdminTable, { Cell, HeadCell, Row } from '@/components/admin/AdminTable';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import { formatExact, formatWhen, StatusPill } from '@/components/integrations/shared';
import { MONO_STACK } from '@/theme/theme';
import type {
  MCPCapabilityResponse,
  MCPServer,
  MCPServerFormData,
  MCPTransport,
} from '@/types/integration';

const TRANSPORTS: MCPTransport[] = ['http', 'https', 'websocket', 'stdio'];

const EMPTY_SERVER: MCPServerFormData = {
  name: '',
  description: '',
  version: '1.0.0',
  transport: 'http',
  endpoint: '',
  authToken: '',
  enabled: true,
};

interface MCPServerManagerProps {
  servers: MCPServer[];
  loading: boolean;
  saving: boolean;
  onRegister: (server: Partial<MCPServerFormData>) => Promise<void>;
  onUpdate: (serverId: string, server: Partial<MCPServerFormData>) => Promise<void>;
  onDelete: (serverId: string) => Promise<void>;
  onStart: (serverId: string) => Promise<void>;
  onStop: (serverId: string) => Promise<void>;
  onRestart: (serverId: string) => Promise<void>;
  onInspect: (serverId: string) => Promise<MCPCapabilityResponse>;
}

function SummaryChip({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'primary' | 'success' | 'warning' | 'secondary';
}) {
  return (
    <Box
      sx={(t) => ({
        px: 1.75,
        py: 1.25,
        borderRadius: 2,
        border: 1,
        borderColor: t.vars.palette.divider,
        bgcolor: `rgba(${t.vars.palette[tone].mainChannel} / 0.05)`,
      })}
    >
      <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
        {label}
      </Typography>
      <Typography variant="h5" sx={{ fontWeight: 750, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
        {value}
      </Typography>
    </Box>
  );
}

export default function MCPServerManager({
  servers,
  loading,
  saving,
  onRegister,
  onUpdate,
  onDelete,
  onStart,
  onStop,
  onRestart,
  onInspect,
}: MCPServerManagerProps) {
  const [open, setOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<MCPServerFormData>(EMPTY_SERVER);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<MCPServer | null>(null);

  const [inspecting, setInspecting] = React.useState<MCPServer | null>(null);
  const [inspection, setInspection] = React.useState<MCPCapabilityResponse | null>(null);
  const [inspectError, setInspectError] = React.useState<string | null>(null);

  const totals = React.useMemo(
    () => ({
      servers: servers.length,
      running: servers.filter((s) => s.status === 'Running').length,
      tools: servers.reduce((sum, s) => sum + s.toolCount, 0),
      resources: servers.reduce((sum, s) => sum + s.resourceCount, 0),
      prompts: servers.reduce((sum, s) => sum + s.promptCount, 0),
    }),
    [servers],
  );

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_SERVER);
    setFormError(null);
    setOpen(true);
  };

  const openEdit = (server: MCPServer) => {
    setEditingId(server.serverId);
    setForm({
      name: server.name,
      description: server.description ?? '',
      version: server.version,
      transport: server.transport,
      endpoint: server.endpoint,
      // Never prefilled: the client is not sent the stored token, and an empty
      // value means "leave it alone" on save.
      authToken: '',
      enabled: server.enabled,
    });
    setFormError(null);
    setOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) {
      setFormError('Give the server a name.');
      return;
    }
    if (!form.endpoint.trim()) {
      setFormError(
        form.transport === 'stdio'
          ? 'Give the command line that launches the server.'
          : 'Give the server URL.',
      );
      return;
    }

    setFormError(null);
    try {
      if (editingId) {
        await onUpdate(editingId, form);
      } else {
        await onRegister(form);
      }
      setOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'The server could not be saved.');
    }
  };

  /** Runs a lifecycle action with that row marked busy. */
  const runFor = async (serverId: string, action: () => Promise<void>) => {
    setBusyId(serverId);
    try {
      await action();
    } catch {
      // The hook records the message; the page-level banner shows it.
    } finally {
      setBusyId(null);
    }
  };

  const inspect = async (server: MCPServer) => {
    setInspecting(server);
    setInspection(null);
    setInspectError(null);
    try {
      setInspection(await onInspect(server.serverId));
    } catch (err) {
      setInspectError(
        err instanceof Error ? err.message : 'The server did not answer the capability request.',
      );
    }
  };

  return (
    <PanelCard
      title="MCP Server Manager"
      subtitle="Register Model Context Protocol servers and control their lifecycle"
      action={
        <Button variant="contained" size="small" startIcon={<AddIcon />} onClick={openCreate}>
          Register server
        </Button>
      }
      flush
    >
      <Stack spacing={2} sx={{ p: 1 }}>
        <Grid container spacing={1.5}>
          {[
            { label: 'Servers', value: totals.servers, tone: 'primary' as const },
            { label: 'Running', value: totals.running, tone: 'success' as const },
            { label: 'Tools', value: totals.tools, tone: 'warning' as const },
            { label: 'Resources', value: totals.resources, tone: 'secondary' as const },
            { label: 'Prompts', value: totals.prompts, tone: 'primary' as const },
          ].map((item) => (
            <Grid key={item.label} size={{ xs: 6, sm: 4, lg: 2.4 }}>
              <SummaryChip {...item} />
            </Grid>
          ))}
        </Grid>

        <Divider />

        {loading ? (
          <Skeleton variant="rounded" height={220} />
        ) : servers.length === 0 ? (
          <EmptyState
            icon={HubIcon}
            title="No MCP servers registered"
            description="Register a Model Context Protocol server to borrow its tools, resources and prompts. Registering does not connect — start the server when you are ready."
            action={{ label: 'Register a server', onClick: openCreate }}
            dense
          />
        ) : (
          <AdminTable
            minWidth={980}
            head={
              <>
                <HeadCell>Server</HeadCell>
                <HeadCell>Status</HeadCell>
                <HeadCell>Transport</HeadCell>
                <HeadCell>Endpoint</HeadCell>
                <HeadCell>Capabilities</HeadCell>
                <HeadCell align="right">Tools</HeadCell>
                <HeadCell align="right">Res.</HeadCell>
                <HeadCell align="right">Prompts</HeadCell>
                <HeadCell>Version</HeadCell>
                <HeadCell align="right">Actions</HeadCell>
              </>
            }
          >
            {servers.map((server) => {
              const busy = busyId === server.serverId || saving;
              const isRunning = server.status === 'Running';

              return (
                <Row key={server.serverId}>
                  <Cell bold>
                    <Stack spacing={0.25}>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        {server.name}
                        {server.authenticated && (
                          <Tooltip title="An authentication token is configured">
                            <Chip size="small" variant="outlined" label="auth" sx={{ height: 18 }} />
                          </Tooltip>
                        )}
                      </Stack>
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        {server.description || 'No description'}
                      </Typography>
                    </Stack>
                  </Cell>

                  <Cell>
                    <Stack spacing={0.5}>
                      <StatusPill
                        status={server.status}
                        title={server.lastError ?? undefined}
                      />
                      {server.lastSeenAt && (
                        <Tooltip title={formatExact(server.lastSeenAt)}>
                          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                            seen {formatWhen(server.lastSeenAt)}
                          </Typography>
                        </Tooltip>
                      )}
                    </Stack>
                  </Cell>

                  <Cell>
                    <Chip size="small" variant="outlined" label={server.transport} />
                  </Cell>

                  <Cell>
                    <Tooltip title={server.endpoint}>
                      <Typography
                        variant="caption"
                        sx={{
                          fontFamily: MONO_STACK,
                          display: 'block',
                          maxWidth: 200,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {server.endpoint}
                      </Typography>
                    </Tooltip>
                  </Cell>

                  <Cell>
                    {server.capabilities.length === 0 ? (
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        not negotiated
                      </Typography>
                    ) : (
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                        {server.capabilities.map((capability) => (
                          <Chip
                            key={capability}
                            size="small"
                            variant="outlined"
                            label={capability}
                            sx={{ height: 20 }}
                          />
                        ))}
                      </Stack>
                    )}
                  </Cell>

                  <Cell align="right">{server.toolCount}</Cell>
                  <Cell align="right">{server.resourceCount}</Cell>
                  <Cell align="right">{server.promptCount}</Cell>
                  <Cell nowrap>{server.version}</Cell>

                  <Cell align="right">
                    <Stack direction="row" spacing={0.25} justifyContent="flex-end">
                      {busy ? (
                        <CircularProgress size={18} sx={{ mx: 1.5, my: 0.75 }} />
                      ) : (
                        <>
                          <Tooltip
                            title={isRunning ? 'Already running' : 'Connect and mirror its tools'}
                          >
                            <span>
                              <IconButton
                                size="small"
                                color="success"
                                disabled={isRunning}
                                onClick={() =>
                                  void runFor(server.serverId, () => onStart(server.serverId))
                                }
                              >
                                <PlayIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>

                          <Tooltip
                            title={
                              isRunning
                                ? 'Disconnect and withdraw its tools'
                                : 'Already stopped'
                            }
                          >
                            <span>
                              <IconButton
                                size="small"
                                disabled={!isRunning}
                                onClick={() =>
                                  void runFor(server.serverId, () => onStop(server.serverId))
                                }
                              >
                                <StopIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>

                          <Tooltip title="Restart and rediscover">
                            <IconButton
                              size="small"
                              onClick={() =>
                                void runFor(server.serverId, () => onRestart(server.serverId))
                              }
                            >
                              <RestartIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>

                          <Tooltip title="Inspect tools, resources and prompts">
                            <IconButton size="small" onClick={() => void inspect(server)}>
                              <VisibilityIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>

                          <Tooltip title="Edit configuration">
                            <IconButton size="small" onClick={() => openEdit(server)}>
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>

                          <Tooltip title="Remove server">
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => setConfirmDelete(server)}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </>
                      )}
                    </Stack>
                  </Cell>
                </Row>
              );
            })}
          </AdminTable>
        )}
      </Stack>

      {/* ------------------------------------------------ register / edit */}
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editingId ? 'Edit MCP server' : 'Register MCP server'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.25} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}

            <TextField
              label="Server name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              fullWidth
              autoFocus
              required
            />

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                select
                label="Transport"
                value={form.transport}
                onChange={(e) =>
                  setForm({ ...form, transport: e.target.value as MCPTransport })
                }
                sx={{ minWidth: 160 }}
              >
                {TRANSPORTS.map((transport) => (
                  <MenuItem key={transport} value={transport}>
                    {transport}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                label="Version"
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
                sx={{ minWidth: 140 }}
              />
            </Stack>

            <TextField
              label={form.transport === 'stdio' ? 'Command' : 'Endpoint URL'}
              value={form.endpoint}
              onChange={(e) => setForm({ ...form, endpoint: e.target.value })}
              fullWidth
              required
              placeholder={
                form.transport === 'stdio'
                  ? 'npx -y @modelcontextprotocol/server-filesystem /data'
                  : 'https://mcp.internal.example.com/rpc'
              }
              helperText={
                form.transport === 'stdio'
                  ? 'A stdio server is launched as a local process. Only http is reachable from this deployment.'
                  : 'JSON-RPC 2.0 endpoint. The platform calls tools/list against it.'
              }
            />

            <TextField
              label="Authentication token"
              type="password"
              value={form.authToken}
              onChange={(e) => setForm({ ...form, authToken: e.target.value })}
              fullWidth
              placeholder={editingId ? '•••••••• (unchanged)' : 'Optional bearer token'}
              helperText="Sent as a bearer token. Leave blank to keep the stored value."
            />

            <TextField
              label="Description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              fullWidth
              multiline
              rows={2}
            />

            <FormControlLabel
              control={
                <Switch
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                />
              }
              label="Enabled"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="text" onClick={() => setOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => void save()}
            disabled={saving}
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
          >
            {editingId ? 'Save changes' : 'Register'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ------------------------------------------------------- inspector */}
      <Dialog
        open={Boolean(inspecting)}
        onClose={() => setInspecting(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>{inspecting?.name} — capabilities</DialogTitle>
        <DialogContent dividers>
          {inspectError ? (
            <Alert severity="error">{inspectError}</Alert>
          ) : !inspection ? (
            <Stack spacing={1.5} sx={{ py: 2 }}>
              <Skeleton variant="rounded" height={28} />
              <Skeleton variant="rounded" height={90} />
              <Skeleton variant="rounded" height={90} />
            </Stack>
          ) : (
            <Stack spacing={3}>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {inspection.capabilities.length === 0 ? (
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    The server advertised no capabilities.
                  </Typography>
                ) : (
                  inspection.capabilities.map((capability) => (
                    <Chip key={capability} size="small" color="primary" label={capability} />
                  ))
                )}
              </Stack>

              {(
                [
                  ['Tools', inspection.tools],
                  ['Resources', inspection.resources],
                  ['Prompts', inspection.prompts],
                ] as const
              ).map(([label, items]) => (
                <Box key={label}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                    {label} ({items.length})
                  </Typography>
                  {items.length === 0 ? (
                    <Typography variant="body2" sx={{ color: 'text.disabled' }}>
                      This server exposes none. That is legal — the MCP spec makes{' '}
                      {label.toLowerCase()} optional.
                    </Typography>
                  ) : (
                    <Stack spacing={0.75}>
                      {items.map((item, index) => (
                        <Box
                          key={item.name ?? item.uri ?? index}
                          sx={(t) => ({
                            px: 1.5,
                            py: 1,
                            borderRadius: 1.5,
                            border: 1,
                            borderColor: t.vars.palette.divider,
                          })}
                        >
                          <Typography variant="body2" sx={{ fontWeight: 650, fontFamily: MONO_STACK }}>
                            {item.name ?? item.uri}
                          </Typography>
                          {item.description && (
                            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                              {item.description}
                            </Typography>
                          )}
                        </Box>
                      ))}
                    </Stack>
                  )}
                </Box>
              ))}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="text" onClick={() => setInspecting(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Remove MCP server"
        message={`Remove '${confirmDelete?.name}'? Its mirrored tools are withdrawn from the catalogue, and any agent bound to one loses it.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (confirmDelete) await onDelete(confirmDelete.serverId);
          setConfirmDelete(null);
        }}
      />
    </PanelCard>
  );
}
