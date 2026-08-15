'use client';

/**
 * External API gateway.
 *
 * The "API Gateway" box in the Sprint 7 architecture diagram, and the surface
 * for the `APIEndpoint` model the brief's type list names. Registers external
 * HTTP endpoints the platform can call, with their authentication held
 * server-side.
 *
 * Two properties this panel depends on and makes visible:
 *
 * - **The credential never reaches the browser.** It is written once here and
 *   stored; the list contract carries `authenticated`, never the value. The
 *   call is made by the backend, so a token for a partner API is not handed to
 *   whoever opens the console.
 * - **A non-2xx answer is a result, not an error.** Invoking an endpoint that
 *   replies 404 renders the 404 and the body. Only a transport failure — DNS,
 *   refused connection, timeout — is reported as the gateway failing to reach
 *   anything at all.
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
  Grid,
  IconButton,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ApiIcon from '@mui/icons-material/Api';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import PlayIcon from '@mui/icons-material/PlayArrow';

import AdminTable, { Cell, HeadCell, Row } from '@/components/admin/AdminTable';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import { formatDuration, formatExact, formatWhen } from '@/components/integrations/shared';
import { MONO_STACK } from '@/theme/theme';
import type {
  APIEndpoint,
  APIEndpointCallResult,
  APIEndpointFormData,
  Connector,
} from '@/types/integration';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'];

const AUTH_TYPES: Array<{ value: APIEndpointFormData['authType']; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'bearer', label: 'Bearer token' },
  { value: 'basic', label: 'Basic auth' },
  { value: 'header', label: 'Custom header' },
];

const EMPTY_ENDPOINT: APIEndpointFormData = {
  name: '',
  description: '',
  method: 'GET',
  url: '',
  authType: 'none',
  credentials: {},
  headers: {},
  timeoutSeconds: 30,
  connectorId: null,
};

interface APIGatewayProps {
  endpoints: APIEndpoint[];
  connectors: Connector[];
  loading: boolean;
  saving: boolean;
  onCreate: (endpoint: Partial<APIEndpointFormData>) => Promise<void>;
  onDelete: (endpointId: string) => Promise<void>;
  onCall: (endpointId: string, body?: unknown) => Promise<APIEndpointCallResult>;
}

/** Key/value rows for custom headers. */
function HeaderEditor({
  headers,
  onChange,
}: {
  headers: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
}) {
  const rows = Object.entries(headers);

  const setAt = (index: number, key: string, value: string) => {
    const next = rows.map((row, i) => (i === index ? [key, value] : row));
    onChange(Object.fromEntries(next.filter(([k]) => k)));
  };

  return (
    <Box>
      <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
        Custom headers
      </Typography>
      <Stack spacing={1} sx={{ mt: 0.75 }}>
        {rows.map(([key, value], index) => (
          <Stack key={index} direction="row" spacing={1}>
            <TextField
              size="small"
              placeholder="Header"
              value={key}
              onChange={(e) => setAt(index, e.target.value, value)}
              sx={{ flex: 1 }}
            />
            <TextField
              size="small"
              placeholder="Value"
              value={value}
              onChange={(e) => setAt(index, key, e.target.value)}
              sx={{ flex: 1.4 }}
            />
            <IconButton
              size="small"
              onClick={() =>
                onChange(Object.fromEntries(rows.filter((_, i) => i !== index)))
              }
            >
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Stack>
        ))}
        <Button
          size="small"
          variant="text"
          startIcon={<AddIcon />}
          onClick={() => onChange({ ...headers, '': '' })}
          sx={{ alignSelf: 'flex-start' }}
        >
          Add header
        </Button>
      </Stack>
    </Box>
  );
}

export default function APIGateway({
  endpoints,
  connectors,
  loading,
  saving,
  onCreate,
  onDelete,
  onCall,
}: APIGatewayProps) {
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState<APIEndpointFormData>(EMPTY_ENDPOINT);
  const [formError, setFormError] = React.useState<string | null>(null);

  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<(APIEndpointCallResult & { name: string }) | null>(
    null,
  );
  const [confirmDelete, setConfirmDelete] = React.useState<APIEndpoint | null>(null);

  const installed = connectors.filter((c) => c.installed);

  const openCreate = () => {
    setForm(EMPTY_ENDPOINT);
    setFormError(null);
    setOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) {
      setFormError('Give the endpoint a name.');
      return;
    }
    if (!/^https?:\/\//i.test(form.url.trim())) {
      setFormError('The URL must start with http:// or https://.');
      return;
    }
    if (form.authType === 'bearer' && !form.credentials.token) {
      setFormError('A bearer endpoint needs a token.');
      return;
    }
    if (form.authType === 'basic' && !form.credentials.username) {
      setFormError('Basic auth needs a username and password.');
      return;
    }
    if (form.authType === 'header' && !(form.credentials.header && form.credentials.value)) {
      setFormError('A custom header needs both a name and a value.');
      return;
    }

    setFormError(null);
    try {
      await onCreate({
        ...form,
        // Drop the blank row the header editor leaves behind.
        headers: Object.fromEntries(Object.entries(form.headers).filter(([k]) => k)),
      });
      setOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'The endpoint could not be saved.');
    }
  };

  const call = async (endpoint: APIEndpoint) => {
    setBusyId(endpoint.endpointId);
    try {
      setResult({ ...(await onCall(endpoint.endpointId)), name: endpoint.name });
    } catch (err) {
      // A transport failure answers 502, which the API layer raises. That is
      // still a result the operator needs to see, not a page-level error.
      setResult({
        endpointId: endpoint.endpointId,
        name: endpoint.name,
        success: false,
        error: err instanceof Error ? err.message : 'The endpoint could not be reached.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PanelCard
      title="API Gateway"
      subtitle="External HTTP endpoints the platform can call, with their credentials held server-side"
      action={
        <Button variant="contained" size="small" startIcon={<AddIcon />} onClick={openCreate}>
          Register endpoint
        </Button>
      }
      flush
    >
      <Stack spacing={2} sx={{ p: 1 }}>
        {loading ? (
          <Skeleton variant="rounded" height={220} />
        ) : endpoints.length === 0 ? (
          <EmptyState
            icon={ApiIcon}
            title="No endpoints registered"
            description="Register an external API and the platform can call it on your behalf — the credential is stored server-side and never returned to the browser."
            action={{ label: 'Register an endpoint', onClick: openCreate }}
            dense
          />
        ) : (
          <AdminTable
            minWidth={900}
            head={
              <>
                <HeadCell>Endpoint</HeadCell>
                <HeadCell>Method</HeadCell>
                <HeadCell>URL</HeadCell>
                <HeadCell>Auth</HeadCell>
                <HeadCell align="right">Timeout</HeadCell>
                <HeadCell align="right">Calls</HeadCell>
                <HeadCell>Last called</HeadCell>
                <HeadCell align="right">Actions</HeadCell>
              </>
            }
          >
            {endpoints.map((endpoint) => (
              <Row key={endpoint.endpointId}>
                <Cell bold>
                  <Stack spacing={0.25}>
                    {endpoint.name}
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      {endpoint.description || 'No description'}
                    </Typography>
                  </Stack>
                </Cell>

                <Cell>
                  <Chip
                    size="small"
                    variant="outlined"
                    label={endpoint.method}
                    color={endpoint.method === 'GET' ? 'info' : 'secondary'}
                  />
                </Cell>

                <Cell>
                  <Tooltip title={endpoint.url}>
                    <Typography
                      variant="caption"
                      sx={{
                        fontFamily: MONO_STACK,
                        display: 'block',
                        maxWidth: 260,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {endpoint.url}
                    </Typography>
                  </Tooltip>
                </Cell>

                <Cell>
                  <Chip
                    size="small"
                    variant="outlined"
                    color={endpoint.authenticated ? 'success' : 'default'}
                    label={endpoint.authenticated ? endpoint.authType : 'none'}
                  />
                </Cell>

                <Cell align="right" nowrap>
                  {endpoint.timeoutSeconds}s
                </Cell>
                <Cell align="right">{endpoint.callCount.toLocaleString()}</Cell>

                <Cell nowrap>
                  <Tooltip title={formatExact(endpoint.lastCalledAt)}>
                    <span>{formatWhen(endpoint.lastCalledAt)}</span>
                  </Tooltip>
                </Cell>

                <Cell align="right">
                  <Stack direction="row" spacing={0.25} justifyContent="flex-end">
                    {busyId === endpoint.endpointId ? (
                      <CircularProgress size={18} sx={{ mx: 1.5, my: 0.75 }} />
                    ) : (
                      <>
                        <Tooltip title="Call this endpoint now">
                          <IconButton size="small" color="primary" onClick={() => void call(endpoint)}>
                            <PlayIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Remove">
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => setConfirmDelete(endpoint)}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </>
                    )}
                  </Stack>
                </Cell>
              </Row>
            ))}
          </AdminTable>
        )}
      </Stack>

      {/* ------------------------------------------------------- register */}
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Register API endpoint</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2.25} sx={{ mt: 0.5 }}>
            {formError && <Alert severity="error">{formError}</Alert>}

            <TextField
              label="Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              fullWidth
              autoFocus
              required
            />

            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  select
                  label="Method"
                  value={form.method}
                  onChange={(e) => setForm({ ...form, method: e.target.value })}
                  fullWidth
                >
                  {METHODS.map((method) => (
                    <MenuItem key={method} value={method}>
                      {method}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 8 }}>
                <TextField
                  label="URL"
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  fullWidth
                  required
                  placeholder="https://api.partner.example.com/v1/orders"
                />
              </Grid>
            </Grid>

            <TextField
              select
              label="Authentication"
              value={form.authType}
              onChange={(e) =>
                setForm({
                  ...form,
                  authType: e.target.value as APIEndpointFormData['authType'],
                  // Clear the previous scheme's fields so a switch cannot leave
                  // a stale credential behind.
                  credentials: {},
                })
              }
              fullWidth
            >
              {AUTH_TYPES.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </TextField>

            {form.authType === 'bearer' && (
              <TextField
                label="Token"
                type="password"
                value={form.credentials.token ?? ''}
                onChange={(e) => setForm({ ...form, credentials: { token: e.target.value } })}
                fullWidth
                required
                helperText="Sent as Authorization: Bearer …. Stored server-side and never returned."
              />
            )}

            {form.authType === 'basic' && (
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="Username"
                  value={form.credentials.username ?? ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      credentials: { ...form.credentials, username: e.target.value },
                    })
                  }
                  fullWidth
                  required
                />
                <TextField
                  label="Password"
                  type="password"
                  value={form.credentials.password ?? ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      credentials: { ...form.credentials, password: e.target.value },
                    })
                  }
                  fullWidth
                  required
                />
              </Stack>
            )}

            {form.authType === 'header' && (
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="Header name"
                  value={form.credentials.header ?? ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      credentials: { ...form.credentials, header: e.target.value },
                    })
                  }
                  fullWidth
                  required
                  placeholder="X-API-Key"
                />
                <TextField
                  label="Header value"
                  type="password"
                  value={form.credentials.value ?? ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      credentials: { ...form.credentials, value: e.target.value },
                    })
                  }
                  fullWidth
                  required
                />
              </Stack>
            )}

            <HeaderEditor
              headers={form.headers}
              onChange={(headers) => setForm({ ...form, headers })}
            />

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Timeout (s)"
                type="number"
                value={form.timeoutSeconds}
                onChange={(e) => setForm({ ...form, timeoutSeconds: Number(e.target.value) })}
                slotProps={{ htmlInput: { min: 1, max: 300 } }}
                sx={{ minWidth: 140 }}
              />
              <TextField
                select
                label="Related connector"
                value={form.connectorId ?? ''}
                onChange={(e) => setForm({ ...form, connectorId: e.target.value || null })}
                fullWidth
                helperText="Optional. Groups this endpoint with a connector for reporting."
              >
                <MenuItem value="">None</MenuItem>
                {installed.map((connector) => (
                  <MenuItem key={connector.connectorId} value={connector.connectorId}>
                    {connector.name}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>

            <TextField
              label="Description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              fullWidth
              multiline
              rows={2}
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
            Register
          </Button>
        </DialogActions>
      </Dialog>

      {/* ----------------------------------------------------- call result */}
      <Dialog open={Boolean(result)} onClose={() => setResult(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{result?.name} — response</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <Alert severity={result?.success ? 'success' : 'error'}>
              {result?.error
                ? result.error
                : `HTTP ${result?.statusCode} in ${formatDuration(result?.durationMs ?? 0)}`}
            </Alert>
            {result?.body && (
              <Box>
                <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                  Response body
                </Typography>
                <Box
                  component="pre"
                  sx={(t) => ({
                    mt: 0.75,
                    p: 1.5,
                    m: 0,
                    borderRadius: 1.5,
                    border: 1,
                    borderColor: t.vars.palette.divider,
                    bgcolor: t.vars.palette.agentic.surfaceHover,
                    fontFamily: MONO_STACK,
                    fontSize: '0.75rem',
                    maxHeight: 320,
                    overflow: 'auto',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  })}
                >
                  {result.body}
                </Box>
              </Box>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="text" onClick={() => setResult(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Remove endpoint"
        message={`Remove '${confirmDelete?.name}'? Its stored credential is deleted. Nothing at the remote API is changed.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (confirmDelete) await onDelete(confirmDelete.endpointId);
          setConfirmDelete(null);
        }}
      />
    </PanelCard>
  );
}
