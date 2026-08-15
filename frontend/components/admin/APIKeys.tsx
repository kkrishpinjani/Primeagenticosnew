'use client';

/**
 * API credential lifecycle: issue, rotate, revoke, expiry and usage.
 *
 * The full secret exists in the browser exactly once — in the dialog shown
 * straight after issue or rotation — and is never held in list state. The table
 * only ever has the prefix, which is all the server returns afterwards.
 *
 * Rotation and revocation are separated on purpose: rotation keeps the key's
 * identity, scopes and audit history while replacing the secret, so callers
 * update one value instead of being re-onboarded.
 */

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import BlockIcon from '@mui/icons-material/Block';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import RotateIcon from '@mui/icons-material/Autorenew';
import ScheduleIcon from '@mui/icons-material/ScheduleOutlined';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import { useSnackbar } from 'notistack';

import AdminTable, { Cell, HeadCell, Row } from '@/components/admin/AdminTable';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import { MONO_STACK } from '@/theme/theme';
import type { APIKey, APIKeyIssued } from '@/types/admin';

const SCOPES = ['read', 'write', 'execute', 'admin'];
const EXPIRY_CHOICES = [
  { label: '30 days', value: 30 },
  { label: '90 days', value: 90 },
  { label: '1 year', value: 365 },
  { label: 'Never expires', value: 0 },
];

/** Inside this window a key is reported as expiring so it can be rotated in time. */
const WARN_DAYS = 14;

function daysUntil(iso?: string | null): number | null {
  if (!iso) return null;
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

function relative(iso?: string | null): string {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

interface Props {
  apiKeys: APIKey[];
  loading: boolean;
  saving: boolean;
  onCreate: (name: string, scopes: string[], expiresInDays?: number | null) => Promise<APIKeyIssued>;
  onRotate: (apiKeyId: string) => Promise<APIKeyIssued>;
  onRevoke: (apiKeyId: string) => Promise<void>;
  onSetExpiry: (apiKeyId: string, expiresInDays: number | null) => Promise<void>;
}

export default function APIKeys({
  apiKeys,
  loading,
  saving,
  onCreate,
  onRotate,
  onRevoke,
  onSetExpiry,
}: Props) {
  const { enqueueSnackbar } = useSnackbar();

  const [showPrefixes, setShowPrefixes] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [scopes, setScopes] = React.useState<string[]>(['read']);
  const [expiry, setExpiry] = React.useState(90);
  const [formError, setFormError] = React.useState<string | null>(null);

  const [issued, setIssued] = React.useState<{ secret: string; name: string; rotated: boolean } | null>(null);
  const [confirmRevoke, setConfirmRevoke] = React.useState<APIKey | null>(null);
  const [confirmRotate, setConfirmRotate] = React.useState<APIKey | null>(null);
  const [expiryFor, setExpiryFor] = React.useState<APIKey | null>(null);
  const [expiryDays, setExpiryDays] = React.useState(90);

  const stats = React.useMemo(() => {
    const active = apiKeys.filter((k) => k.active);
    return {
      total: apiKeys.length,
      active: active.length,
      expiring: active.filter((k) => {
        const d = daysUntil(k.expiresAt);
        return d !== null && d <= WARN_DAYS;
      }).length,
      revoked: apiKeys.filter((k) => !k.active).length,
    };
  }, [apiKeys]);

  const copy = (value: string, label: string) => {
    void navigator.clipboard.writeText(value);
    enqueueSnackbar(`${label} copied`, { variant: 'success' });
  };

  const create = async () => {
    setFormError(null);
    try {
      const result = await onCreate(name.trim(), scopes, expiry || null);
      setIssued({ secret: result.secret, name: result.apiKey.name, rotated: false });
      setCreateOpen(false);
      setName('');
      setScopes(['read']);
      setExpiry(90);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not issue the key.');
    }
  };

  return (
    <PanelCard
      title="API Keys"
      subtitle={`${stats.active} active · ${stats.expiring} expiring soon · ${stats.revoked} revoked`}
      action={
        <Stack direction="row" spacing={0.5}>
          <Tooltip title={showPrefixes ? 'Hide prefixes' : 'Show prefixes'}>
            <IconButton size="small" onClick={() => setShowPrefixes((v) => !v)}>
              {showPrefixes ? (
                <VisibilityOffIcon fontSize="small" />
              ) : (
                <VisibilityIcon fontSize="small" />
              )}
            </IconButton>
          </Tooltip>
          <Button size="small" startIcon={<AddIcon />} onClick={() => setCreateOpen(true)} disabled={loading}>
            Issue key
          </Button>
        </Stack>
      }
      flush
    >
      <Stack spacing={2}>
        {stats.expiring > 0 && (
          <Alert severity="warning" sx={{ mx: 1 }}>
            {stats.expiring} key{stats.expiring === 1 ? '' : 's'} expire within {WARN_DAYS} days.
            Rotate {stats.expiring === 1 ? 'it' : 'them'} before anything calling the API starts
            failing.
          </Alert>
        )}

        {loading ? (
          <Box sx={{ p: 1.5 }}>
            <Skeleton variant="rounded" height={240} />
          </Box>
        ) : apiKeys.length === 0 ? (
          <EmptyState
            icon={VpnKeyIcon}
            title="No API keys issued"
            description="Issue a key to let a CI pipeline or external service call the platform."
            action={{ label: 'Issue a key', onClick: () => setCreateOpen(true) }}
            dense
          />
        ) : (
          <AdminTable
            minWidth={900}
            head={
              <>
                <HeadCell>Name</HeadCell>
                <HeadCell>Key</HeadCell>
                <HeadCell>Scopes</HeadCell>
                <HeadCell>Created by</HeadCell>
                <HeadCell>Last used</HeadCell>
                <HeadCell>Expires</HeadCell>
                <HeadCell>Status</HeadCell>
                <HeadCell align="right">Actions</HeadCell>
              </>
            }
          >
            {apiKeys.map((key) => {
              const days = daysUntil(key.expiresAt);
              const expiringSoon = key.active && days !== null && days <= WARN_DAYS;

              return (
                <Row key={key.apiKeyId}>
                  <Cell bold>{key.name}</Cell>

                  <Cell nowrap>
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <Typography variant="caption" sx={{ fontFamily: MONO_STACK }}>
                        {showPrefixes ? `${key.prefix}…` : '••••••••••'}
                      </Typography>
                      {showPrefixes && (
                        <Tooltip title="Copy prefix">
                          <IconButton size="small" onClick={() => copy(key.prefix, 'Prefix')}>
                            <ContentCopyIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Stack>
                  </Cell>

                  <Cell>
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                      {key.scopes.map((scope) => (
                        <Chip key={scope} size="small" variant="outlined" label={scope} />
                      ))}
                    </Stack>
                  </Cell>

                  <Cell>{key.createdBy || '—'}</Cell>

                  <Cell nowrap>
                    <Stack>
                      <Typography variant="caption">{relative(key.lastUsedAt)}</Typography>
                      {key.usageCount > 0 && (
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          {key.usageCount} call{key.usageCount === 1 ? '' : 's'}
                        </Typography>
                      )}
                    </Stack>
                  </Cell>

                  <Cell nowrap>
                    {key.expiresAt ? (
                      <Typography
                        variant="caption"
                        sx={{ color: expiringSoon ? 'warning.main' : 'text.secondary', fontWeight: expiringSoon ? 700 : 400 }}
                      >
                        {days !== null && days < 0
                          ? 'expired'
                          : `in ${days} day${days === 1 ? '' : 's'}`}
                      </Typography>
                    ) : (
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        never
                      </Typography>
                    )}
                  </Cell>

                  <Cell>
                    <Chip
                      size="small"
                      color={key.active ? 'success' : 'error'}
                      label={key.active ? 'Active' : 'Revoked'}
                    />
                  </Cell>

                  <Cell align="right">
                    <Stack direction="row" spacing={0.25} justifyContent="flex-end">
                      <Tooltip title="Change expiry">
                        <span>
                          <IconButton
                            size="small"
                            disabled={!key.active || saving}
                            onClick={() => {
                              setExpiryFor(key);
                              setExpiryDays(daysUntil(key.expiresAt) ?? 0);
                            }}
                          >
                            <ScheduleIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title={key.active ? 'Rotate secret' : 'A revoked key cannot be rotated'}>
                        <span>
                          <IconButton
                            size="small"
                            disabled={!key.active || saving}
                            onClick={() => setConfirmRotate(key)}
                          >
                            <RotateIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title={key.active ? 'Revoke' : 'Already revoked'}>
                        <span>
                          <IconButton
                            size="small"
                            color="error"
                            disabled={!key.active || saving}
                            onClick={() => setConfirmRevoke(key)}
                          >
                            <BlockIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                    </Stack>
                  </Cell>
                </Row>
              );
            })}
          </AdminTable>
        )}
      </Stack>

      {/* Issue */}
      <Dialog
        open={createOpen}
        onClose={saving ? undefined : () => setCreateOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle component="div">
          <Typography variant="h6">Issue an API key</Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <TextField
              label="Key name"
              fullWidth
              autoFocus
              placeholder="e.g. ci-pipeline"
              value={name}
              helperText="Name it after the caller, so a rotation later is obviously safe."
              onChange={(e) => setName(e.target.value)}
            />
            <Box>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Scopes
              </Typography>
              <Stack direction="row" spacing={0.75} sx={{ mt: 0.75 }} flexWrap="wrap" useFlexGap>
                {SCOPES.map((scope) => (
                  <Chip
                    key={scope}
                    label={scope}
                    color={scopes.includes(scope) ? 'primary' : 'default'}
                    variant={scopes.includes(scope) ? 'filled' : 'outlined'}
                    onClick={() =>
                      setScopes((prev) =>
                        prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
                      )
                    }
                  />
                ))}
              </Stack>
            </Box>
            <TextField
              select
              label="Expires"
              fullWidth
              value={expiry}
              helperText="A key with an expiry limits the damage if it ever leaks."
              onChange={(e) => setExpiry(Number(e.target.value))}
            >
              {EXPIRY_CHOICES.map((choice) => (
                <MenuItem key={choice.label} value={choice.value}>
                  {choice.label}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setCreateOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={create} disabled={saving || name.trim().length < 2 || scopes.length === 0}>
            Issue key
          </Button>
        </DialogActions>
      </Dialog>

      {/* Secret — shown once */}
      <Dialog open={Boolean(issued)} onClose={() => setIssued(null)} maxWidth="sm" fullWidth>
        <DialogTitle component="div">
          <Typography variant="h6">Copy your key now</Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity="warning">
              This is the only time <strong>{issued?.name}</strong> is shown. Only its hash is
              stored — it cannot be retrieved again.
              {issued?.rotated && ' The previous secret has already stopped working.'}
            </Alert>
            <Box
              sx={(t) => ({
                p: 1.5,
                borderRadius: 2,
                border: 1,
                borderColor: t.vars.palette.divider,
                bgcolor: t.vars.palette.agentic.surfaceHover,
                fontFamily: MONO_STACK,
                fontSize: '0.8125rem',
                wordBreak: 'break-all',
                display: 'flex',
                alignItems: 'center',
                gap: 1,
              })}
            >
              <Box sx={{ flex: 1 }}>{issued?.secret}</Box>
              <IconButton size="small" onClick={() => copy(issued?.secret ?? '', 'Secret')}>
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Box>
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setIssued(null)}>Done</Button>
        </DialogActions>
      </Dialog>

      {/* Expiry */}
      <Dialog open={Boolean(expiryFor)} onClose={() => setExpiryFor(null)} maxWidth="xs" fullWidth>
        <DialogTitle component="div">
          <Typography variant="h6">Change expiry</Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <TextField
            select
            label="Expires"
            fullWidth
            value={expiryDays > 0 ? expiryDays : 0}
            sx={{ mt: 1 }}
            onChange={(e) => setExpiryDays(Number(e.target.value))}
          >
            {EXPIRY_CHOICES.map((choice) => (
              <MenuItem key={choice.label} value={choice.value}>
                {choice.label}
              </MenuItem>
            ))}
          </TextField>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setExpiryFor(null)} disabled={saving}>
            Cancel
          </Button>
          <Button
            disabled={saving}
            onClick={async () => {
              if (!expiryFor) return;
              try {
                await onSetExpiry(expiryFor.apiKeyId, expiryDays || null);
                enqueueSnackbar('Expiry updated', { variant: 'success' });
              } catch (err) {
                enqueueSnackbar(err instanceof Error ? err.message : 'Update failed', {
                  variant: 'error',
                });
              } finally {
                setExpiryFor(null);
              }
            }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmRotate)}
        title="Rotate this key?"
        message={`A new secret is issued for “${confirmRotate?.name}” and the current one stops working immediately. Anything using it must be updated.`}
        confirmLabel="Rotate"
        onCancel={() => setConfirmRotate(null)}
        onConfirm={async () => {
          if (!confirmRotate) return;
          try {
            const result = await onRotate(confirmRotate.apiKeyId);
            setIssued({ secret: result.secret, name: result.apiKey.name, rotated: true });
          } catch (err) {
            enqueueSnackbar(err instanceof Error ? err.message : 'Rotation failed', {
              variant: 'error',
            });
          } finally {
            setConfirmRotate(null);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmRevoke)}
        title="Revoke this key?"
        message={`“${confirmRevoke?.name}” stops working immediately and cannot be reinstated. Issue a new key if access is needed again.`}
        confirmLabel="Revoke"
        destructive
        onCancel={() => setConfirmRevoke(null)}
        onConfirm={async () => {
          if (!confirmRevoke) return;
          try {
            await onRevoke(confirmRevoke.apiKeyId);
            enqueueSnackbar(`“${confirmRevoke.name}” revoked`, { variant: 'info' });
          } catch (err) {
            enqueueSnackbar(err instanceof Error ? err.message : 'Revoke failed', {
              variant: 'error',
            });
          } finally {
            setConfirmRevoke(null);
          }
        }}
      />
    </PanelCard>
  );
}
