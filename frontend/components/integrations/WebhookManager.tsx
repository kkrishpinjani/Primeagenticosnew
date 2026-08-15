'use client';

/**
 * Webhook configuration and monitoring (Sprint 7, file 8/10).
 *
 * Manages both directions, the retry policy, the shared secret, the event
 * subscriptions and the delivery history.
 *
 * The two directions genuinely differ, and the UI reflects that rather than
 * flattening them:
 *
 * - An **outgoing** hook has an endpoint the operator supplies; testing it
 *   makes a real signed delivery and reports the status code and attempt count.
 * - An **incoming** hook is served *by* the platform, so its endpoint is
 *   generated and read-only. There is nothing to call, so "test" returns the
 *   URL and the signing recipe the upstream sender needs instead of pretending
 *   to deliver something.
 *
 * The secret is shown only on an explicit, audited reveal — the list contract
 * carries `secretConfigured`, never the value.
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
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/EditOutlined';
import KeyIcon from '@mui/icons-material/KeyOutlined';
import SendIcon from '@mui/icons-material/Send';
import WebhookIcon from '@mui/icons-material/Webhook';

import AdminTable, { Cell, HeadCell, Row } from '@/components/admin/AdminTable';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import {
  formatDuration,
  formatExact,
  formatWhen,
  StatusPill,
} from '@/components/integrations/shared';
import { MONO_STACK } from '@/theme/theme';
import type {
  Webhook,
  WebhookDelivery,
  WebhookDirection,
  WebhookFormData,
  WebhookTestResult,
} from '@/types/integration';

const EMPTY_WEBHOOK: WebhookFormData = {
  name: '',
  description: '',
  direction: 'Outgoing',
  endpoint: '',
  active: true,
  events: [],
  headers: {},
  retryCount: 3,
  retryBackoffSeconds: 2,
  timeoutSeconds: 15,
};

interface WebhookManagerProps {
  webhooks: Webhook[];
  deliveries: WebhookDelivery[];
  availableEvents: string[];
  loading: boolean;
  saving: boolean;
  onCreate: (webhook: Partial<WebhookFormData>) => Promise<void>;
  onUpdate: (webhookId: string, webhook: Partial<WebhookFormData>) => Promise<void>;
  onDelete: (webhookId: string) => Promise<void>;
  onTest: (webhookId: string) => Promise<WebhookTestResult>;
  onRevealSecret: (webhookId: string) => Promise<string>;
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = React.useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard access can be denied; the value is selectable either way.
    }
  };

  return (
    <TextField
      label={label}
      value={value}
      fullWidth
      size="small"
      slotProps={{
        input: {
          readOnly: true,
          sx: { fontFamily: MONO_STACK, fontSize: '0.8125rem' },
          endAdornment: (
            <Tooltip title={copied ? 'Copied' : 'Copy'}>
              <IconButton size="small" onClick={() => void copy()}>
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          ),
        },
      }}
    />
  );
}

export default function WebhookManager({
  webhooks,
  deliveries,
  availableEvents,
  loading,
  saving,
  onCreate,
  onUpdate,
  onDelete,
  onTest,
  onRevealSecret,
}: WebhookManagerProps) {
  const [tab, setTab] = React.useState<'webhooks' | 'deliveries'>('webhooks');

  const [open, setOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<WebhookFormData>(EMPTY_WEBHOOK);
  const [formError, setFormError] = React.useState<string | null>(null);

  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [testResult, setTestResult] = React.useState<
    (WebhookTestResult & { name: string }) | null
  >(null);
  const [secret, setSecret] = React.useState<{ name: string; value: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<Webhook | null>(null);

  const totals = React.useMemo(
    () => ({
      total: webhooks.length,
      active: webhooks.filter((w) => w.active).length,
      incoming: webhooks.filter((w) => w.direction === 'Incoming').length,
      outgoing: webhooks.filter((w) => w.direction === 'Outgoing').length,
      failures: webhooks.reduce((sum, w) => sum + w.failureCount, 0),
    }),
    [webhooks],
  );

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_WEBHOOK);
    setFormError(null);
    setOpen(true);
  };

  const openEdit = (webhook: Webhook) => {
    setEditingId(webhook.webhookId);
    setForm({
      name: webhook.name,
      description: webhook.description,
      direction: webhook.direction,
      endpoint: webhook.direction === 'Outgoing' ? webhook.endpoint : '',
      active: webhook.active,
      events: webhook.events,
      headers: webhook.headers,
      retryCount: webhook.retryCount,
      retryBackoffSeconds: webhook.retryBackoffSeconds,
      timeoutSeconds: webhook.timeoutSeconds,
      rotateSecret: false,
    });
    setFormError(null);
    setOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) {
      setFormError('Give the webhook a name.');
      return;
    }
    if (form.direction === 'Outgoing' && !/^https?:\/\//i.test(form.endpoint.trim())) {
      setFormError('An outgoing webhook needs an http:// or https:// endpoint.');
      return;
    }

    setFormError(null);
    try {
      if (editingId) {
        await onUpdate(editingId, form);
      } else {
        await onCreate(form);
      }
      setOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'The webhook could not be saved.');
    }
  };

  const test = async (webhook: Webhook) => {
    setBusyId(webhook.webhookId);
    try {
      setTestResult({ ...(await onTest(webhook.webhookId)), name: webhook.name });
    } catch (err) {
      setTestResult({
        webhookId: webhook.webhookId,
        name: webhook.name,
        direction: webhook.direction,
        delivered: false,
        error: err instanceof Error ? err.message : 'The delivery could not be attempted.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const reveal = async (webhook: Webhook) => {
    setBusyId(webhook.webhookId);
    try {
      setSecret({ name: webhook.name, value: await onRevealSecret(webhook.webhookId) });
    } finally {
      setBusyId(null);
    }
  };

  const webhookName = (id: string) =>
    webhooks.find((w) => w.webhookId === id)?.name ?? id;

  return (
    <PanelCard
      title="Webhook Manager"
      subtitle="Incoming and outgoing webhooks, retry policy, secrets and delivery history"
      action={
        <Button variant="contained" size="small" startIcon={<AddIcon />} onClick={openCreate}>
          New webhook
        </Button>
      }
      flush
    >
      <Stack spacing={2} sx={{ p: 1 }}>
        <Grid container spacing={1.5}>
          {[
            { label: 'Total', value: totals.total, tone: 'primary' as const },
            { label: 'Active', value: totals.active, tone: 'success' as const },
            { label: 'Incoming', value: totals.incoming, tone: 'info' as const },
            { label: 'Outgoing', value: totals.outgoing, tone: 'secondary' as const },
            { label: 'Failures', value: totals.failures, tone: 'error' as const },
          ].map((item) => (
            <Grid key={item.label} size={{ xs: 6, sm: 4, lg: 2.4 }}>
              <Box
                sx={(t) => ({
                  px: 1.75,
                  py: 1.25,
                  borderRadius: 2,
                  border: 1,
                  borderColor: t.vars.palette.divider,
                  bgcolor: `rgba(${t.vars.palette[item.tone].mainChannel} / 0.05)`,
                })}
              >
                <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                  {item.label}
                </Typography>
                <Typography
                  variant="h5"
                  sx={{ fontWeight: 750, letterSpacing: '-0.02em', lineHeight: 1.2 }}
                >
                  {item.value}
                </Typography>
              </Box>
            </Grid>
          ))}
        </Grid>

        <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ minHeight: 40 }}>
          <Tab value="webhooks" label={`Webhooks (${webhooks.length})`} sx={{ minHeight: 40 }} />
          <Tab
            value="deliveries"
            label={`Delivery history (${deliveries.length})`}
            sx={{ minHeight: 40 }}
          />
        </Tabs>
        <Divider />

        {loading ? (
          <Skeleton variant="rounded" height={240} />
        ) : tab === 'webhooks' ? (
          webhooks.length === 0 ? (
            <EmptyState
              icon={WebhookIcon}
              title="No webhooks configured"
              description="Outgoing webhooks push platform events to another system. Incoming webhooks give an upstream system a signed address to call."
              action={{ label: 'Create a webhook', onClick: openCreate }}
              dense
            />
          ) : (
            <AdminTable
              minWidth={1000}
              head={
                <>
                  <HeadCell>Webhook</HeadCell>
                  <HeadCell>Direction</HeadCell>
                  <HeadCell>Endpoint</HeadCell>
                  <HeadCell>Events</HeadCell>
                  <HeadCell>Secret</HeadCell>
                  <HeadCell align="right">Retries</HeadCell>
                  <HeadCell>Last trigger</HeadCell>
                  <HeadCell align="right">OK / Fail</HeadCell>
                  <HeadCell align="center">Active</HeadCell>
                  <HeadCell align="right">Actions</HeadCell>
                </>
              }
            >
              {webhooks.map((webhook) => {
                const busy = busyId === webhook.webhookId;
                return (
                  <Row key={webhook.webhookId}>
                    <Cell bold>
                      <Stack spacing={0.25}>
                        {webhook.name}
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          {webhook.description || 'No description'}
                        </Typography>
                      </Stack>
                    </Cell>

                    <Cell>
                      <Chip
                        size="small"
                        variant="outlined"
                        color={webhook.direction === 'Incoming' ? 'info' : 'secondary'}
                        label={webhook.direction}
                      />
                    </Cell>

                    <Cell>
                      <Tooltip title={webhook.endpoint}>
                        <Typography
                          variant="caption"
                          sx={{
                            fontFamily: MONO_STACK,
                            display: 'block',
                            maxWidth: 230,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {webhook.endpoint}
                        </Typography>
                      </Tooltip>
                    </Cell>

                    <Cell>
                      {webhook.events.length === 0 ? (
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          all events
                        </Typography>
                      ) : (
                        <Tooltip title={webhook.events.join(', ')}>
                          <Chip
                            size="small"
                            variant="outlined"
                            label={`${webhook.events.length} subscribed`}
                          />
                        </Tooltip>
                      )}
                    </Cell>

                    <Cell>
                      <Chip
                        size="small"
                        color={webhook.secretConfigured ? 'success' : 'warning'}
                        variant="outlined"
                        label={webhook.secretConfigured ? 'Configured' : 'Missing'}
                      />
                    </Cell>

                    <Cell align="right">
                      <Tooltip
                        title={`Backoff starts at ${webhook.retryBackoffSeconds}s and doubles · timeout ${webhook.timeoutSeconds}s`}
                      >
                        <span>{webhook.retryCount}</span>
                      </Tooltip>
                    </Cell>

                    <Cell nowrap>
                      <Tooltip title={formatExact(webhook.lastTriggeredAt)}>
                        <span>{formatWhen(webhook.lastTriggeredAt)}</span>
                      </Tooltip>
                    </Cell>

                    <Cell align="right" nowrap>
                      <Typography component="span" variant="caption" sx={{ color: 'success.main' }}>
                        {webhook.successCount}
                      </Typography>
                      {' / '}
                      <Typography
                        component="span"
                        variant="caption"
                        sx={{ color: webhook.failureCount ? 'error.main' : 'text.disabled' }}
                      >
                        {webhook.failureCount}
                      </Typography>
                    </Cell>

                    <Cell align="center">
                      <Switch
                        size="small"
                        checked={webhook.active}
                        disabled={saving}
                        onChange={(e) =>
                          void onUpdate(webhook.webhookId, {
                            name: webhook.name,
                            description: webhook.description,
                            direction: webhook.direction,
                            endpoint: webhook.endpoint,
                            events: webhook.events,
                            headers: webhook.headers,
                            retryCount: webhook.retryCount,
                            retryBackoffSeconds: webhook.retryBackoffSeconds,
                            timeoutSeconds: webhook.timeoutSeconds,
                            active: e.target.checked,
                          })
                        }
                      />
                    </Cell>

                    <Cell align="right">
                      <Stack direction="row" spacing={0.25} justifyContent="flex-end">
                        {busy ? (
                          <CircularProgress size={18} sx={{ mx: 1.5, my: 0.75 }} />
                        ) : (
                          <>
                            <Tooltip
                              title={
                                webhook.direction === 'Outgoing'
                                  ? 'Send a real signed test delivery'
                                  : 'Show the address and signing recipe'
                              }
                            >
                              <IconButton size="small" onClick={() => void test(webhook)}>
                                <SendIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Reveal the shared secret (audited)">
                              <IconButton size="small" onClick={() => void reveal(webhook)}>
                                <KeyIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Edit">
                              <IconButton size="small" onClick={() => openEdit(webhook)}>
                                <EditIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Delete">
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() => setConfirmDelete(webhook)}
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
          )
        ) : deliveries.length === 0 ? (
          <EmptyState
            icon={SendIcon}
            title="No deliveries yet"
            description="Every attempt — outgoing and incoming — is recorded here with its response code, attempt count and elapsed time."
            dense
          />
        ) : (
          <AdminTable
            minWidth={900}
            head={
              <>
                <HeadCell>When</HeadCell>
                <HeadCell>Webhook</HeadCell>
                <HeadCell>Event</HeadCell>
                <HeadCell>Direction</HeadCell>
                <HeadCell>Status</HeadCell>
                <HeadCell align="right">Code</HeadCell>
                <HeadCell align="right">Attempts</HeadCell>
                <HeadCell align="right">Duration</HeadCell>
                <HeadCell>Detail</HeadCell>
              </>
            }
          >
            {deliveries.map((delivery) => (
              <Row key={delivery.deliveryId}>
                <Cell nowrap>
                  <Tooltip title={formatExact(delivery.createdAt)}>
                    <span>{formatWhen(delivery.createdAt)}</span>
                  </Tooltip>
                </Cell>
                <Cell bold>{webhookName(delivery.webhookId)}</Cell>
                <Cell>
                  <Typography variant="caption" sx={{ fontFamily: MONO_STACK }}>
                    {delivery.event}
                  </Typography>
                </Cell>
                <Cell>
                  <Chip size="small" variant="outlined" label={delivery.direction} />
                </Cell>
                <Cell>
                  <StatusPill status={delivery.status} />
                </Cell>
                <Cell align="right">{delivery.statusCode ?? '—'}</Cell>
                <Cell align="right">{delivery.attempts}</Cell>
                <Cell align="right" nowrap>
                  {formatDuration(delivery.durationMs)}
                </Cell>
                <Cell>
                  <Tooltip title={delivery.error ?? delivery.responseBody ?? ''}>
                    <Typography
                      variant="caption"
                      sx={{
                        color: delivery.error ? 'error.main' : 'text.disabled',
                        display: 'block',
                        maxWidth: 240,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {delivery.error ?? delivery.responseBody ?? '—'}
                    </Typography>
                  </Tooltip>
                </Cell>
              </Row>
            ))}
          </AdminTable>
        )}
      </Stack>

      {/* --------------------------------------------------- create / edit */}
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editingId ? 'Edit webhook' : 'Create webhook'}</DialogTitle>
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

            <TextField
              select
              label="Direction"
              value={form.direction}
              onChange={(e) =>
                setForm({ ...form, direction: e.target.value as WebhookDirection })
              }
              fullWidth
              helperText={
                form.direction === 'Outgoing'
                  ? 'The platform POSTs a signed payload to your endpoint.'
                  : 'The platform serves an address for an upstream system to call. Its URL is generated.'
              }
            >
              <MenuItem value="Outgoing">Outgoing — the platform sends</MenuItem>
              <MenuItem value="Incoming">Incoming — the platform receives</MenuItem>
            </TextField>

            {form.direction === 'Outgoing' && (
              <TextField
                label="Endpoint URL"
                value={form.endpoint}
                onChange={(e) => setForm({ ...form, endpoint: e.target.value })}
                fullWidth
                required
                placeholder="https://ops.example.com/hooks/agenticos"
              />
            )}

            <TextField
              select
              label="Event subscriptions"
              value={form.events}
              onChange={(e) =>
                setForm({
                  ...form,
                  events:
                    typeof e.target.value === 'string'
                      ? e.target.value.split(',')
                      : (e.target.value as unknown as string[]),
                })
              }
              fullWidth
              slotProps={{
                select: {
                  multiple: true,
                  renderValue: (selected) =>
                    (selected as string[]).length === 0
                      ? 'All events'
                      : `${(selected as string[]).length} selected`,
                },
              }}
              helperText="Leave empty to receive every event."
            >
              {availableEvents.map((event) => (
                <MenuItem key={event} value={event}>
                  {event}
                </MenuItem>
              ))}
            </TextField>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Retries"
                type="number"
                value={form.retryCount}
                onChange={(e) => setForm({ ...form, retryCount: Number(e.target.value) })}
                slotProps={{ htmlInput: { min: 0, max: 10 } }}
                fullWidth
              />
              <TextField
                label="Backoff (s)"
                type="number"
                value={form.retryBackoffSeconds}
                onChange={(e) =>
                  setForm({ ...form, retryBackoffSeconds: Number(e.target.value) })
                }
                slotProps={{ htmlInput: { min: 0, max: 300 } }}
                fullWidth
                helperText="Doubles each attempt"
              />
              <TextField
                label="Timeout (s)"
                type="number"
                value={form.timeoutSeconds}
                onChange={(e) => setForm({ ...form, timeoutSeconds: Number(e.target.value) })}
                slotProps={{ htmlInput: { min: 1, max: 120 } }}
                fullWidth
              />
            </Stack>

            <TextField
              label="Description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              fullWidth
              multiline
              rows={2}
            />

            <Stack direction="row" spacing={3} flexWrap="wrap">
              <FormControlLabel
                control={
                  <Switch
                    checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  />
                }
                label="Active"
              />
              {editingId && (
                <FormControlLabel
                  control={
                    <Switch
                      checked={Boolean(form.rotateSecret)}
                      onChange={(e) => setForm({ ...form, rotateSecret: e.target.checked })}
                    />
                  }
                  label="Rotate the shared secret"
                />
              )}
            </Stack>

            {!editingId && (
              <Alert severity="info">
                A shared secret is generated automatically. Outgoing deliveries are signed with it;
                incoming ones are verified against it.
              </Alert>
            )}
            {form.rotateSecret && (
              <Alert severity="warning">
                Rotating invalidates the current secret immediately. Anything already signing with
                it will be refused until it is updated.
              </Alert>
            )}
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
            {editingId ? 'Save changes' : 'Create webhook'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ------------------------------------------------------ test result */}
      <Dialog open={Boolean(testResult)} onClose={() => setTestResult(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{testResult?.name} — test</DialogTitle>
        <DialogContent dividers>
          {testResult?.direction === 'Incoming' ? (
            <Stack spacing={2} sx={{ mt: 0.5 }}>
              <Alert severity="info">{testResult.message}</Alert>
              <CopyField label="Endpoint" value={testResult.endpoint ?? ''} />
              <CopyField label="Signature header" value={testResult.signatureHeader ?? ''} />
              <CopyField label="Sample body" value={testResult.sampleBody ?? ''} />
              <CopyField label="Signature for that body" value={testResult.sampleSignature ?? ''} />
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                The signature covers <code>&lt;timestamp&gt;.&lt;body&gt;</code> with HMAC-SHA256,
                and is only accepted within five minutes of its timestamp.
              </Typography>
            </Stack>
          ) : (
            <Stack spacing={2} sx={{ mt: 0.5 }}>
              <Alert severity={testResult?.delivered ? 'success' : 'error'}>
                {testResult?.delivered
                  ? `Delivered with HTTP ${testResult.statusCode} after ${testResult.attempts} attempt(s), in ${formatDuration(testResult.durationMs ?? 0)}.`
                  : (testResult?.error ??
                    `The endpoint answered HTTP ${testResult?.statusCode ?? '—'}.`)}
              </Alert>
              {testResult?.deliveryId && (
                <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                  Recorded as delivery {testResult.deliveryId} — see the delivery history tab.
                </Typography>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="text" onClick={() => setTestResult(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {/* ---------------------------------------------------------- secret */}
      <Dialog open={Boolean(secret)} onClose={() => setSecret(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{secret?.name} — shared secret</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <CopyField label="Secret" value={secret?.value ?? ''} />
            <Alert severity="warning">
              This request was recorded in the audit log. Treat the value as a credential — it
              authenticates every delivery in both directions.
            </Alert>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="text" onClick={() => setSecret(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete webhook"
        message={`Delete '${confirmDelete?.name}'? Its delivery history is removed with it, and any upstream system calling this address will start receiving 404s.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (confirmDelete) await onDelete(confirmDelete.webhookId);
          setConfirmDelete(null);
        }}
      />
    </PanelCard>
  );
}
