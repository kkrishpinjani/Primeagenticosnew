'use client';

/**
 * User lifecycle: invite, edit, enable/disable/suspend, reset password,
 * assign organisation and roles, search, filter and bulk operations.
 *
 * Superuser rows have their destructive actions disabled with the reason in a
 * tooltip rather than hidden — the backend refuses them anyway, and a silently
 * missing button reads as a bug.
 */

import * as React from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  InputAdornment,
  ListItemText,
  Menu,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/PersonAdd';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/EditOutlined';
import KeyIcon from '@mui/icons-material/LockReset';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import PeopleIcon from '@mui/icons-material/PeopleAltOutlined';
import SearchIcon from '@mui/icons-material/Search';
import { useSnackbar } from 'notistack';

import AdminTable, { Cell, HeadCell, Row } from '@/components/admin/AdminTable';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import { MONO_STACK } from '@/theme/theme';
import type {
  BulkUserAction,
  Organization,
  PasswordResetResult,
  Role,
  User,
  UserFormData,
  UserStatus,
} from '@/types/admin';

const STATUSES: UserStatus[] = ['Active', 'Inactive', 'Pending', 'Suspended', 'Locked'];

const STATUS_COLOR: Record<UserStatus, 'success' | 'warning' | 'default' | 'error'> = {
  Active: 'success',
  Pending: 'warning',
  Inactive: 'default',
  Suspended: 'error',
  Locked: 'error',
};

const EMPTY_FORM: UserFormData = {
  firstName: '',
  lastName: '',
  email: '',
  password: '',
  roleIds: [],
  organizationId: '',
  status: 'Active',
  jobTitle: '',
};

function relative(iso?: string | null): string {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

function initials(user: User): string {
  return `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase() || '?';
}

interface Props {
  users: User[];
  roles: Role[];
  organizations: Organization[];
  loading: boolean;
  saving: boolean;
  search: string;
  onSearch: (value: string) => void;
  onCreate: (data: UserFormData) => Promise<User>;
  onUpdate: (userId: string, data: Partial<UserFormData>) => Promise<User>;
  onDelete: (userId: string) => Promise<void>;
  onSetStatus: (userId: string, status: UserStatus) => Promise<void>;
  onResetPassword: (userId: string, newPassword?: string) => Promise<PasswordResetResult>;
  onBulk: (userIds: string[], action: BulkUserAction, roleId?: string) => Promise<{ message: string }>;
}

export default function UserManagement({
  users,
  roles,
  organizations,
  loading,
  saving,
  search,
  onSearch,
  onCreate,
  onUpdate,
  onDelete,
  onSetStatus,
  onResetPassword,
  onBulk,
}: Props) {
  const { enqueueSnackbar } = useSnackbar();

  const [statusFilter, setStatusFilter] = React.useState<UserStatus | 'All'>('All');
  const [roleFilter, setRoleFilter] = React.useState('All');
  const [selected, setSelected] = React.useState<string[]>([]);

  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<User | null>(null);
  const [form, setForm] = React.useState<UserFormData>(EMPTY_FORM);
  const [formError, setFormError] = React.useState<string | null>(null);

  const [confirm, setConfirm] = React.useState<{ user: User } | null>(null);
  const [issuedPassword, setIssuedPassword] = React.useState<{ email: string; secret: string } | null>(null);
  const [menu, setMenu] = React.useState<{ el: HTMLElement; user: User } | null>(null);
  const [bulkMenu, setBulkMenu] = React.useState<HTMLElement | null>(null);

  const visible = React.useMemo(
    () =>
      users.filter(
        (u) =>
          (statusFilter === 'All' || u.status === statusFilter) &&
          (roleFilter === 'All' || u.roleIds.includes(roleFilter)),
      ),
    [users, statusFilter, roleFilter],
  );

  // Selections must not survive a filter change that hides the rows.
  React.useEffect(() => {
    setSelected((prev) => prev.filter((id) => visible.some((u) => u.userId === id)));
  }, [visible]);

  const selectable = visible.filter((u) => !u.isSuperuser);
  const allSelected = selectable.length > 0 && selected.length === selectable.length;

  /* ------------------------------------------------------------- editing */

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, organizationId: organizations[0]?.organizationId ?? '' });
    setFormError(null);
    setEditorOpen(true);
  };

  const openEdit = (user: User) => {
    setEditing(user);
    setForm({
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      password: '',
      roleIds: user.roleIds,
      organizationId: user.organizationId,
      status: user.status,
      jobTitle: '',
    });
    setFormError(null);
    setEditorOpen(true);
  };

  const valid =
    form.firstName.trim().length > 0 &&
    /\S+@\S+\.\S+/.test(form.email) &&
    (editing !== null || !form.password || form.password.length >= 8);

  const submit = async () => {
    setFormError(null);
    try {
      if (editing) {
        await onUpdate(editing.userId, {
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          roleIds: form.roleIds,
          organizationId: form.organizationId || undefined,
          status: form.status,
        });
        enqueueSnackbar(`${form.firstName} ${form.lastName} updated`, { variant: 'success' });
      } else {
        await onCreate({ ...form, password: form.password || undefined });
        enqueueSnackbar(
          form.password
            ? `${form.firstName} can sign in now`
            : `${form.firstName} invited — set a password to activate the account`,
          { variant: 'success' },
        );
      }
      setEditorOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save the user.');
    }
  };

  /* ------------------------------------------------------------- actions */

  const changeStatus = async (user: User, status: UserStatus) => {
    try {
      await onSetStatus(user.userId, status);
      enqueueSnackbar(
        status === 'Active'
          ? `${user.email} reactivated`
          : `${user.email} set to ${status.toLowerCase()} — active sessions ended`,
        { variant: status === 'Active' ? 'success' : 'info' },
      );
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Status change failed', {
        variant: 'error',
      });
    }
  };

  const resetPassword = async (user: User) => {
    try {
      const result = await onResetPassword(user.userId);
      if (result.temporaryPassword) {
        setIssuedPassword({ email: user.email, secret: result.temporaryPassword });
      }
      enqueueSnackbar(`Password reset for ${user.email}; their sessions were ended`, {
        variant: 'success',
      });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Reset failed', { variant: 'error' });
    }
  };

  const runBulk = async (action: BulkUserAction, roleId?: string) => {
    setBulkMenu(null);
    try {
      const result = await onBulk(selected, action, roleId);
      enqueueSnackbar(result.message, { variant: 'success' });
      setSelected([]);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Bulk action failed', {
        variant: 'error',
      });
    }
  };

  /* -------------------------------------------------------------- render */

  return (
    <PanelCard
      title="User Management"
      subtitle={`${visible.length} of ${users.length} account${users.length === 1 ? '' : 's'}`}
      action={
        <Button size="small" startIcon={<AddIcon />} onClick={openCreate} disabled={loading}>
          New user
        </Button>
      }
      flush
    >
      <Stack spacing={2}>
        {/* Filters */}
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ px: 1 }}>
          <TextField
            size="small"
            fullWidth
            placeholder="Search name, email, role or organisation…"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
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
            label="Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as UserStatus | 'All')}
            sx={{ minWidth: 150 }}
          >
            <MenuItem value="All">All statuses</MenuItem>
            {STATUSES.map((s) => (
              <MenuItem key={s} value={s}>
                {s}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="Role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            sx={{ minWidth: 160 }}
          >
            <MenuItem value="All">All roles</MenuItem>
            {roles.map((r) => (
              <MenuItem key={r.roleId} value={r.roleId}>
                {r.name}
              </MenuItem>
            ))}
          </TextField>
        </Stack>

        {/* Bulk bar — only once something is selected */}
        {selected.length > 0 && (
          <Stack
            direction="row"
            alignItems="center"
            spacing={1.5}
            sx={(t) => ({
              mx: 1,
              px: 2,
              py: 1,
              borderRadius: 2,
              bgcolor: `rgba(${t.vars.palette.primary.mainChannel} / 0.08)`,
            })}
          >
            <Typography variant="body2" sx={{ fontWeight: 650 }}>
              {selected.length} selected
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Button size="small" disabled={saving} onClick={(e) => setBulkMenu(e.currentTarget)}>
              Bulk actions
            </Button>
            <Button size="small" variant="text" onClick={() => setSelected([])}>
              Clear
            </Button>
          </Stack>
        )}

        {/* Table */}
        {loading ? (
          <Box sx={{ p: 1.5 }}>
            <Skeleton variant="rounded" height={280} />
          </Box>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={PeopleIcon}
            title={users.length === 0 ? 'No users yet' : 'No users match these filters'}
            description={
              users.length === 0
                ? 'Invite your first teammate to get started.'
                : 'Try clearing the search or changing the status and role filters.'
            }
            action={
              users.length === 0
                ? { label: 'Invite a user', onClick: openCreate }
                : {
                    label: 'Clear filters',
                    onClick: () => {
                      onSearch('');
                      setStatusFilter('All');
                      setRoleFilter('All');
                    },
                  }
            }
            dense
          />
        ) : (
          <AdminTable
            minWidth={860}
            head={
              <>
                <HeadCell width={44}>
                  <Checkbox
                    size="small"
                    checked={allSelected}
                    indeterminate={selected.length > 0 && !allSelected}
                    disabled={selectable.length === 0}
                    onChange={(e) =>
                      setSelected(e.target.checked ? selectable.map((u) => u.userId) : [])
                    }
                  />
                </HeadCell>
                <HeadCell>User</HeadCell>
                <HeadCell>Roles</HeadCell>
                <HeadCell>Organisation</HeadCell>
                <HeadCell>Status</HeadCell>
                <HeadCell>Last login</HeadCell>
                <HeadCell align="right">Actions</HeadCell>
              </>
            }
          >
            {visible.map((user) => (
              <Row key={user.userId} selected={selected.includes(user.userId)}>
                <Cell>
                  <Tooltip title={user.isSuperuser ? 'Superusers are excluded from bulk actions' : ''}>
                    <span>
                      <Checkbox
                        size="small"
                        disabled={user.isSuperuser}
                        checked={selected.includes(user.userId)}
                        onChange={(e) =>
                          setSelected((prev) =>
                            e.target.checked
                              ? [...prev, user.userId]
                              : prev.filter((id) => id !== user.userId),
                          )
                        }
                      />
                    </span>
                  </Tooltip>
                </Cell>

                <Cell>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Avatar
                      src={user.avatarUrl ?? undefined}
                      sx={{
                        width: 34,
                        height: 34,
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        background: 'linear-gradient(135deg,#6366F1,#8B5CF6)',
                      }}
                    >
                      {initials(user)}
                    </Avatar>
                    <Box sx={{ minWidth: 0 }}>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Typography component="span" variant="body2" sx={{ fontWeight: 650 }}>
                          {user.firstName} {user.lastName}
                        </Typography>
                        {user.isSuperuser && (
                          <Chip size="small" label="superuser" sx={{ height: 17 }} />
                        )}
                      </Stack>
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        {user.email}
                      </Typography>
                    </Box>
                  </Stack>
                </Cell>

                <Cell>
                  {user.roleIds.length === 0 ? (
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      no role
                    </Typography>
                  ) : (
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                      {user.roleIds.map((id) => (
                        <Chip
                          key={id}
                          size="small"
                          variant="outlined"
                          label={roles.find((r) => r.roleId === id)?.name ?? id}
                        />
                      ))}
                    </Stack>
                  )}
                </Cell>

                <Cell>{user.organizationName ?? '—'}</Cell>

                <Cell>
                  <Chip size="small" color={STATUS_COLOR[user.status]} label={user.status} />
                </Cell>

                <Cell nowrap>{relative(user.lastLoginAt)}</Cell>

                <Cell align="right">
                  <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                    <Tooltip title="Edit">
                      <IconButton size="small" onClick={() => openEdit(user)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <IconButton size="small" onClick={(e) => setMenu({ el: e.currentTarget, user })}>
                      <MoreVertIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                </Cell>
              </Row>
            ))}
          </AdminTable>
        )}
      </Stack>

      {/* Row menu */}
      <Menu anchorEl={menu?.el} open={Boolean(menu)} onClose={() => setMenu(null)}>
        <MenuItem
          onClick={() => {
            if (menu) void resetPassword(menu.user);
            setMenu(null);
          }}
        >
          <KeyIcon fontSize="small" sx={{ mr: 1.5 }} />
          Reset password
        </MenuItem>
        <Divider />
        {STATUSES.filter((s) => s !== 'Locked' && s !== menu?.user.status).map((status) => (
          <MenuItem
            key={status}
            disabled={menu?.user.isSuperuser && status !== 'Active'}
            onClick={() => {
              if (menu) void changeStatus(menu.user, status);
              setMenu(null);
            }}
          >
            Set {status.toLowerCase()}
          </MenuItem>
        ))}
        <Divider />
        <MenuItem
          disabled={menu?.user.isSuperuser}
          onClick={() => {
            if (menu) setConfirm({ user: menu.user });
            setMenu(null);
          }}
          sx={{ color: 'error.main' }}
        >
          <DeleteIcon fontSize="small" sx={{ mr: 1.5 }} />
          Delete user
        </MenuItem>
      </Menu>

      {/* Bulk menu */}
      <Menu anchorEl={bulkMenu} open={Boolean(bulkMenu)} onClose={() => setBulkMenu(null)}>
        <MenuItem onClick={() => void runBulk('enable')}>Enable</MenuItem>
        <MenuItem onClick={() => void runBulk('disable')}>Disable</MenuItem>
        <MenuItem onClick={() => void runBulk('suspend')}>Suspend</MenuItem>
        <Divider />
        {roles.map((role) => (
          <MenuItem key={role.roleId} onClick={() => void runBulk('assignRole', role.roleId)}>
            Assign role: {role.name}
          </MenuItem>
        ))}
        <Divider />
        <MenuItem sx={{ color: 'error.main' }} onClick={() => void runBulk('delete')}>
          Delete selected
        </MenuItem>
      </Menu>

      {/* Editor */}
      <Dialog
        open={editorOpen}
        onClose={saving ? undefined : () => setEditorOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle component="div">
          <Typography variant="h6">{editing ? 'Edit user' : 'Invite a user'}</Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="First name"
                fullWidth
                autoFocus
                value={form.firstName}
                onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
              />
              <TextField
                label="Last name"
                fullWidth
                value={form.lastName}
                onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
              />
            </Stack>

            <TextField
              label="Email"
              type="email"
              fullWidth
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />

            {!editing && (
              <TextField
                label="Password"
                type="password"
                fullWidth
                value={form.password}
                helperText={
                  form.password
                    ? 'Minimum 8 characters. The account is usable immediately.'
                    : 'Leave blank to invite — the account stays pending until a password is set.'
                }
                error={Boolean(form.password) && (form.password?.length ?? 0) < 8}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              />
            )}

            <TextField
              select
              label="Organisation"
              fullWidth
              value={form.organizationId ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, organizationId: e.target.value }))}
            >
              <MenuItem value="">None</MenuItem>
              {organizations.map((org) => (
                <MenuItem key={org.organizationId} value={org.organizationId}>
                  {org.name}
                </MenuItem>
              ))}
            </TextField>

            <Box>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Roles
              </Typography>
              <Select
                multiple
                fullWidth
                size="small"
                displayEmpty
                value={form.roleIds}
                onChange={(e) =>
                  setForm((f) => ({ ...f, roleIds: e.target.value as string[] }))
                }
                renderValue={(picked) =>
                  picked.length === 0 ? (
                    <Typography variant="body2" sx={{ color: 'text.disabled' }}>
                      Default role
                    </Typography>
                  ) : (
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                      {picked.map((id) => (
                        <Chip
                          key={id}
                          size="small"
                          label={roles.find((r) => r.roleId === id)?.name ?? id}
                        />
                      ))}
                    </Stack>
                  )
                }
                sx={{ mt: 0.5 }}
              >
                {roles.map((role) => (
                  <MenuItem key={role.roleId} value={role.roleId}>
                    <Checkbox size="small" checked={form.roleIds.includes(role.roleId)} />
                    <ListItemText primary={role.name} secondary={role.description} />
                  </MenuItem>
                ))}
              </Select>
            </Box>

            {editing && (
              <TextField
                select
                label="Status"
                fullWidth
                value={form.status}
                disabled={editing.isSuperuser}
                helperText={
                  editing.isSuperuser
                    ? 'A superuser cannot be deactivated.'
                    : 'Anything other than Active ends the account’s live sessions.'
                }
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as UserStatus }))}
              >
                {STATUSES.map((s) => (
                  <MenuItem key={s} value={s}>
                    {s}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setEditorOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving || !valid}>
            {editing ? 'Save changes' : 'Create user'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Generated password — shown once */}
      <Dialog open={Boolean(issuedPassword)} onClose={() => setIssuedPassword(null)} maxWidth="sm" fullWidth>
        <DialogTitle component="div">
          <Typography variant="h6">Temporary password</Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity="warning">
              This is the only time it is shown. Only a hash is stored — it cannot be retrieved
              again. {issuedPassword?.email} must change it at next sign-in.
            </Alert>
            <Box
              sx={(t) => ({
                p: 1.5,
                borderRadius: 2,
                border: 1,
                borderColor: t.vars.palette.divider,
                bgcolor: t.vars.palette.agentic.surfaceHover,
                fontFamily: MONO_STACK,
                fontSize: '0.875rem',
                wordBreak: 'break-all',
                display: 'flex',
                alignItems: 'center',
                gap: 1,
              })}
            >
              <Box sx={{ flex: 1 }}>{issuedPassword?.secret}</Box>
              <IconButton
                size="small"
                onClick={() => {
                  void navigator.clipboard.writeText(issuedPassword?.secret ?? '');
                  enqueueSnackbar('Copied', { variant: 'success' });
                }}
              >
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Box>
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setIssuedPassword(null)}>Done</Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete this user?"
        message={
          confirm
            ? `${confirm.user.email} will be removed and their sessions ended. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete user"
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          if (!confirm) return;
          try {
            await onDelete(confirm.user.userId);
            enqueueSnackbar(`${confirm.user.email} deleted`, { variant: 'info' });
          } catch (err) {
            enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', {
              variant: 'error',
            });
          } finally {
            setConfirm(null);
          }
        }}
      />
    </PanelCard>
  );
}
