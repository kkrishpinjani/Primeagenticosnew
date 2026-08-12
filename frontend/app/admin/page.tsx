'use client';

import * as React from 'react';
import {
  Alert,
  Avatar,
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
import KeyIcon from '@mui/icons-material/VpnKey';
import { motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import MCPServersPanel from '@/components/admin/MCPServersPanel';
import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import { MONO_STACK } from '@/theme/theme';
import { adminApi } from '@/services/platformApi';
import type { AdminOverview, AuditRow } from '@/types/platform';

type TabKey = 'users' | 'roles' | 'orgs' | 'keys' | 'mcp' | 'audit';

const OUTCOME_COLOR: Record<string, 'success' | 'error' | 'warning'> = {
  success: 'success',
  denied: 'error',
  rejected: 'warning',
};

function relative(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

function Cell({ children, bold }: { children: React.ReactNode; bold?: boolean }) {
  return (
    <Box
      component="td"
      sx={(t) => ({
        px: 2,
        py: 1.25,
        fontSize: '0.8125rem',
        fontWeight: bold ? 650 : 400,
        borderBottom: 1,
        borderColor: t.vars.palette.divider,
      })}
    >
      {children}
    </Box>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', minWidth: 620 }}>
        <Box component="thead">
          <Box component="tr">
            {head.map((h) => (
              <Box
                key={h}
                component="th"
                sx={(t) => ({
                  textAlign: 'left',
                  px: 2,
                  py: 1.25,
                  fontSize: '0.6875rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: t.vars.palette.text.disabled,
                  borderBottom: 1,
                  borderColor: t.vars.palette.divider,
                })}
              >
                {h}
              </Box>
            ))}
          </Box>
        </Box>
        <Box component="tbody">{children}</Box>
      </Box>
    </Box>
  );
}

function AdminContent() {
  const { enqueueSnackbar } = useSnackbar();

  const [tab, setTab] = React.useState<TabKey>('users');
  const [data, setData] = React.useState<AdminOverview | null>(null);
  const [audit, setAudit] = React.useState<AuditRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [userOpen, setUserOpen] = React.useState(false);
  const [draft, setDraft] = React.useState({
    email: '', fullName: '', password: '', role: 'viewer', jobTitle: '',
  });
  const [keyOpen, setKeyOpen] = React.useState(false);
  const [keyName, setKeyName] = React.useState('');
  const [issued, setIssued] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overview, log] = await Promise.all([adminApi.overview(), adminApi.audit()]);
      setData(overview);
      setAudit(log);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load administration data');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const toggleActive = async (id: number, isActive: boolean) => {
    try {
      await adminApi.updateUser(id, { isActive });
      enqueueSnackbar(isActive ? 'User activated' : 'User deactivated', { variant: 'info' });
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Update failed', { variant: 'error' });
    }
  };

  const changeRole = async (id: number, role: string) => {
    try {
      await adminApi.updateUser(id, { role });
      enqueueSnackbar('Role updated', { variant: 'success' });
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Update failed', { variant: 'error' });
    }
  };

  const createUser = async () => {
    setBusy(true);
    try {
      await adminApi.createUser(draft);
      enqueueSnackbar(`${draft.fullName} created`, { variant: 'success' });
      setUserOpen(false);
      setDraft({ email: '', fullName: '', password: '', role: 'viewer', jobTitle: '' });
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not create user', {
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const createKey = async () => {
    setBusy(true);
    try {
      const res = await adminApi.createKey(keyName, ['read', 'write']);
      setIssued(res.secret);
      setKeyName('');
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not issue key', {
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (keyId: string) => {
    try {
      await adminApi.revokeKey(keyId);
      enqueueSnackbar('Key revoked', { variant: 'info' });
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Revoke failed', { variant: 'error' });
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

  const stats = data?.stats ?? {};

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Administration"
        subtitle="Users, roles, organisations, API keys and the audit trail"
        actions={
          <Stack direction="row" spacing={1.5}>
            <Button variant="outlined" startIcon={<KeyIcon />} onClick={() => setKeyOpen(true)}>
              New API key
            </Button>
            <Button startIcon={<AddIcon />} onClick={() => setUserOpen(true)}>
              New user
            </Button>
          </Stack>
        }
      />

      <Grid container spacing={2.5}>
        {[
          { label: 'Users', value: stats.users, sub: `${stats.activeUsers ?? 0} active` },
          { label: 'Roles', value: stats.roles, sub: 'permission sets' },
          { label: 'Organisations', value: stats.organizations, sub: 'tenants' },
          { label: 'API keys', value: stats.apiKeys, sub: 'active' },
          { label: 'Audit events', value: stats.auditEvents, sub: 'recorded' },
        ].map((s, i) => (
          <Grid key={s.label} size={{ xs: 6, sm: 4, lg: 2.4 }}>
            <Card
              component={motion.div}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: i * 0.05 }}
            >
              <CardContent sx={{ p: 2 }}>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {s.label}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 750, mt: 0.5 }}>
                  {loading ? '—' : (s.value ?? 0)}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                  {s.sub}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" sx={{ px: 1 }}>
          <Tab value="users" label="Users" />
          <Tab value="roles" label="Roles & permissions" />
          <Tab value="orgs" label="Organisations" />
          <Tab value="keys" label="API keys" />
          <Tab value="mcp" label="MCP servers" />
          <Tab value="audit" label="Audit log" />
        </Tabs>
        <Divider />

        {loading ? (
          <Box sx={{ p: 2 }}>
            <Skeleton variant="rounded" height={320} />
          </Box>
        ) : (
          <>
            {tab === 'users' && (
              <Table head={['User', 'Role', 'Organisation', 'Last login', 'Active']}>
                {data!.users.map((u) => (
                  <Box component="tr" key={u.id}>
                    <Cell>
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Avatar sx={{ width: 32, height: 32, fontSize: '0.75rem',
                                      background: 'linear-gradient(135deg,#6366F1,#8B5CF6)' }}>
                          {u.fullName.slice(0, 2).toUpperCase()}
                        </Avatar>
                        <Box>
                          {/* component="span": a Chip is a <div> and body2
                              would otherwise wrap it in a <p>. */}
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Typography component="span" variant="body2" sx={{ fontWeight: 650 }}>
                              {u.fullName}
                            </Typography>
                            {u.isSuperuser && (
                              <Chip size="small" label="superuser" sx={{ height: 17 }} />
                            )}
                          </Stack>
                          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                            {u.email}
                          </Typography>
                        </Box>
                      </Stack>
                    </Cell>
                    <Cell>
                      <TextField
                        select
                        size="small"
                        value={u.role}
                        onChange={(e) => changeRole(u.id, e.target.value)}
                        sx={{ minWidth: 120 }}
                      >
                        {data!.roles.map((r) => (
                          <MenuItem key={r.name} value={r.name}>
                            {r.label}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Cell>
                    <Cell>{u.organizationName ?? '—'}</Cell>
                    <Cell>{u.lastLoginAt ? relative(u.lastLoginAt) : 'never'}</Cell>
                    <Cell>
                      <Tooltip title={u.isSuperuser ? 'A superuser cannot be deactivated' : ''}>
                        <span>
                          <Switch
                            size="small"
                            checked={u.isActive}
                            disabled={u.isSuperuser}
                            onChange={(e) => toggleActive(u.id, e.target.checked)}
                          />
                        </span>
                      </Tooltip>
                    </Cell>
                  </Box>
                ))}
              </Table>
            )}

            {tab === 'roles' && (
              <Table head={['Role', 'Description', 'Users']}>
                {data!.roles.map((r) => (
                  <Box component="tr" key={r.id}>
                    <Cell bold>{r.label}</Cell>
                    <Cell>{r.description ?? '—'}</Cell>
                    <Cell>
                      <Chip size="small" label={r.userCount} />
                    </Cell>
                  </Box>
                ))}
              </Table>
            )}

            {tab === 'orgs' && (
              <Table head={['Organisation', 'Slug', 'Plan', 'Users', 'Created']}>
                {data!.organizations.map((o) => (
                  <Box component="tr" key={o.id}>
                    <Cell bold>{o.name}</Cell>
                    <Cell>
                      <Typography variant="caption" sx={{ fontFamily: MONO_STACK }}>
                        {o.slug}
                      </Typography>
                    </Cell>
                    <Cell>
                      <Chip size="small" color="primary" variant="outlined" label={o.plan} />
                    </Cell>
                    <Cell>{o.userCount}</Cell>
                    <Cell>{new Date(o.createdAt).toLocaleDateString()}</Cell>
                  </Box>
                ))}
              </Table>
            )}

            {tab === 'keys' && (
              <>
                {data!.apiKeys.length === 0 ? (
                  <Box sx={{ p: 3 }}>
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      No API keys issued yet.
                    </Typography>
                  </Box>
                ) : (
                  <Table head={['Name', 'Key', 'Scopes', 'Last used', 'Status']}>
                    {data!.apiKeys.map((k) => (
                      <Box component="tr" key={k.keyId}>
                        <Cell bold>{k.name}</Cell>
                        <Cell>
                          <Typography variant="caption" sx={{ fontFamily: MONO_STACK }}>
                            {k.prefix}…
                          </Typography>
                        </Cell>
                        <Cell>
                          {k.scopes.map((s) => (
                            <Chip key={s} size="small" label={s} sx={{ mr: 0.5 }} />
                          ))}
                        </Cell>
                        <Cell>{k.lastUsedAt ? relative(k.lastUsedAt) : 'never'}</Cell>
                        <Cell>
                          {k.revoked ? (
                            <Chip size="small" color="error" label="revoked" />
                          ) : (
                            <Button size="small" color="error" variant="outlined"
                                    onClick={() => revoke(k.keyId)}>
                              Revoke
                            </Button>
                          )}
                        </Cell>
                      </Box>
                    ))}
                  </Table>
                )}
              </>
            )}

            {tab === 'mcp' && <MCPServersPanel />}

            {tab === 'audit' && (
              <Table head={['When', 'Actor', 'Action', 'Target', 'Outcome']}>
                {audit.map((a) => (
                  <Box component="tr" key={a.eventId}>
                    <Cell>{relative(a.createdAt)}</Cell>
                    <Cell bold>{a.actor}</Cell>
                    <Cell>
                      <Typography variant="caption" sx={{ fontFamily: MONO_STACK }}>
                        {a.action}
                      </Typography>
                      {a.detail && (
                        <Typography variant="caption" sx={{ display: 'block', color: 'text.disabled' }}>
                          {a.detail}
                        </Typography>
                      )}
                    </Cell>
                    <Cell>{a.target || '—'}</Cell>
                    <Cell>
                      <Chip
                        size="small"
                        color={OUTCOME_COLOR[a.outcome] ?? 'default'}
                        label={a.outcome}
                      />
                    </Cell>
                  </Box>
                ))}
              </Table>
            )}
          </>
        )}
      </Card>

      {/* New user */}
      <Dialog open={userOpen} onClose={busy ? undefined : () => setUserOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle component="div">
          <Typography variant="h6">Create user</Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label="Full name" value={draft.fullName}
                       onChange={(e) => setDraft((d) => ({ ...d, fullName: e.target.value }))} autoFocus />
            <TextField label="Email" type="email" value={draft.email}
                       onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))} />
            <TextField label="Job title" value={draft.jobTitle}
                       onChange={(e) => setDraft((d) => ({ ...d, jobTitle: e.target.value }))} />
            <TextField label="Password" type="password" value={draft.password}
                       helperText="Minimum 8 characters"
                       onChange={(e) => setDraft((d) => ({ ...d, password: e.target.value }))} />
            <TextField select label="Role" value={draft.role}
                       onChange={(e) => setDraft((d) => ({ ...d, role: e.target.value }))}>
              {(data?.roles ?? []).map((r) => (
                <MenuItem key={r.name} value={r.name}>{r.label}</MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setUserOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={createUser}
                  disabled={busy || draft.password.length < 8 || !draft.email || draft.fullName.length < 2}>
            Create user
          </Button>
        </DialogActions>
      </Dialog>

      {/* New API key */}
      <Dialog open={keyOpen} onClose={busy ? undefined : () => { setKeyOpen(false); setIssued(null); }}
              maxWidth="sm" fullWidth>
        <DialogTitle component="div">
          <Typography variant="h6">{issued ? 'Copy your key now' : 'Issue an API key'}</Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          {issued ? (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Alert severity="warning">
                This is the only time the key is shown. Only its hash is stored — it cannot be
                retrieved again.
              </Alert>
              <Box
                sx={(t) => ({
                  p: 1.5, borderRadius: 2, border: 1, borderColor: t.vars.palette.divider,
                  bgcolor: t.vars.palette.agentic.surfaceHover, fontFamily: MONO_STACK,
                  fontSize: '0.8125rem', wordBreak: 'break-all',
                  display: 'flex', alignItems: 'center', gap: 1,
                })}
              >
                <Box sx={{ flex: 1 }}>{issued}</Box>
                <IconButton size="small" onClick={() => {
                  navigator.clipboard.writeText(issued);
                  enqueueSnackbar('Copied', { variant: 'success' });
                }}>
                  <ContentCopyIcon fontSize="small" />
                </IconButton>
              </Box>
            </Stack>
          ) : (
            <TextField fullWidth label="Key name" value={keyName} autoFocus sx={{ mt: 1 }}
                       placeholder="e.g. ci-pipeline"
                       onChange={(e) => setKeyName(e.target.value)} />
          )}
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          {issued ? (
            <Button onClick={() => { setKeyOpen(false); setIssued(null); }}>Done</Button>
          ) : (
            <>
              <Button variant="text" onClick={() => setKeyOpen(false)} disabled={busy}>Cancel</Button>
              <Button onClick={createKey} disabled={busy || keyName.trim().length < 2}>
                Issue key
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

export default function AdminPage() {
  return (
    <AppShell>
      <AdminContent />
    </AppShell>
  );
}
