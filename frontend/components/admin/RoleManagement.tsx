'use client';

/**
 * RBAC: the role catalogue and its permission matrix.
 *
 * The matrix edits as a *set* — toggles stage locally and one Save writes the
 * whole grant list. Firing a request per switch would leave a half-applied role
 * behind if one call failed, and the backend's replace-wholesale endpoint is
 * the safer contract.
 *
 * Inherited grants render as checked-but-locked with the parent named in a
 * tooltip: an administrator needs to see the effective permission set, not just
 * the directly-assigned one, and must not be able to "untick" something the
 * parent role still grants.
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
  InputAdornment,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/EditOutlined';
import SaveIcon from '@mui/icons-material/Save';
import SearchIcon from '@mui/icons-material/Search';
import SecurityIcon from '@mui/icons-material/Security';
import { useSnackbar } from 'notistack';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import type { Permission, Role, RoleFormData } from '@/types/admin';

interface Props {
  roles: Role[];
  permissions: Permission[];
  loading: boolean;
  saving: boolean;
  onCreate: (data: RoleFormData) => Promise<Role>;
  onUpdate: (roleId: string, data: Partial<RoleFormData>) => Promise<Role>;
  onDelete: (roleId: string) => Promise<void>;
  onSetPermissions: (roleId: string, permissions: string[]) => Promise<void>;
}

export default function RoleManagement({
  roles,
  permissions,
  loading,
  saving,
  onCreate,
  onUpdate,
  onDelete,
  onSetPermissions,
}: Props) {
  const { enqueueSnackbar } = useSnackbar();

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<string[]>([]);
  const [filter, setFilter] = React.useState('');

  const EMPTY_FORM: RoleFormData = {
    name: '',
    description: '',
    permissions: [],
    inheritsFrom: null,
    isDefault: false,
  };

  const [editorOpen, setEditorOpen] = React.useState(false);
  // null while creating; the role being edited otherwise.
  const [editing, setEditing] = React.useState<Role | null>(null);
  const [form, setForm] = React.useState<RoleFormData>(EMPTY_FORM);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<Role | null>(null);

  const selected = roles.find((r) => r.roleId === selectedId) ?? roles[0] ?? null;

  // Follow the list when it changes (first load, or the selected role is gone).
  React.useEffect(() => {
    if (roles.length > 0 && !roles.some((r) => r.roleId === selectedId)) {
      setSelectedId(roles[0].roleId);
    }
  }, [roles, selectedId]);

  // Reset the staged matrix whenever the selection changes.
  React.useEffect(() => {
    setDraft(selected?.permissions ?? []);
  }, [selected?.roleId, selected?.permissions]);

  const parent = selected?.inheritsFrom
    ? roles.find((r) => r.roleId === selected.inheritsFrom)
    : null;
  const inherited = React.useMemo(
    () => new Set(parent?.permissions ?? []),
    [parent],
  );

  const grouped = React.useMemo(() => {
    const keyword = filter.trim().toLowerCase();
    const matching = keyword
      ? permissions.filter((p) =>
          `${p.resource} ${p.action} ${p.description}`.toLowerCase().includes(keyword),
        )
      : permissions;

    return matching.reduce<Record<string, Permission[]>>((acc, permission) => {
      (acc[permission.resource] ??= []).push(permission);
      return acc;
    }, {});
  }, [permissions, filter]);

  const dirty =
    selected != null &&
    (draft.length !== selected.permissions.length ||
      draft.some((p) => !selected.permissions.includes(p)));

  // 'admin' is deliberately immutable: reducing its grants locks every
  // administrator out of the console, and the backend refuses it too.
  const locked = selected?.roleId === 'admin';

  const toggle = (permissionId: string) => {
    setDraft((prev) =>
      prev.includes(permissionId)
        ? prev.filter((p) => p !== permissionId)
        : [...prev, permissionId],
    );
  };

  const savePermissions = async () => {
    if (!selected) return;
    try {
      await onSetPermissions(selected.roleId, draft);
      enqueueSnackbar(`Permissions saved for ${selected.name}`, { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not save permissions', {
        variant: 'error',
      });
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setEditorOpen(true);
  };

  const openEdit = (role: Role) => {
    setEditing(role);
    setForm({
      name: role.name,
      description: role.description,
      // Permissions are edited through the matrix, not this dialog; carrying
      // them here would let a stale copy overwrite a matrix change.
      permissions: role.permissions,
      inheritsFrom: role.inheritsFrom ?? null,
      isDefault: role.isDefault,
    });
    setFormError(null);
    setEditorOpen(true);
  };

  const submitRole = async () => {
    setFormError(null);
    try {
      if (editing) {
        const updated = await onUpdate(editing.roleId, {
          name: form.name,
          description: form.description,
          inheritsFrom: form.inheritsFrom,
          isDefault: form.isDefault,
        });
        enqueueSnackbar(`Role “${updated.name}” updated`, { variant: 'success' });
      } else {
        const created = await onCreate(form);
        enqueueSnackbar(`Role “${created.name}” created`, { variant: 'success' });
        setSelectedId(created.roleId);
      }
      setEditorOpen(false);
      setForm(EMPTY_FORM);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : `Could not ${editing ? 'update' : 'create'} the role.`,
      );
    }
  };

  return (
    <PanelCard
      title="Role Management"
      subtitle={`${roles.length} role${roles.length === 1 ? '' : 's'} · ${permissions.length} permissions`}
      action={
        <Button size="small" startIcon={<AddIcon />} onClick={openCreate} disabled={loading}>
          New role
        </Button>
      }
    >
      {loading ? (
        <Skeleton variant="rounded" height={380} />
      ) : roles.length === 0 ? (
        <EmptyState
          icon={SecurityIcon}
          title="No roles defined"
          description="Create a role to start granting permissions."
          action={{ label: 'New role', onClick: openCreate }}
          dense
        />
      ) : (
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2.5} sx={{ minHeight: 0 }}>
          {/* Catalogue */}
          <Paper
            variant="outlined"
            sx={{ width: { xs: '100%', md: 260 }, flexShrink: 0, maxHeight: 460, overflow: 'auto' }}
          >
            <List disablePadding>
              {roles.map((role) => (
                <ListItemButton
                  key={role.roleId}
                  selected={selected?.roleId === role.roleId}
                  onClick={() => setSelectedId(role.roleId)}
                  sx={{ alignItems: 'flex-start', py: 1.25 }}
                >
                  <ListItemText
                    primary={
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Typography component="span" variant="body2" sx={{ fontWeight: 650 }}>
                          {role.name}
                        </Typography>
                        {role.systemRole && (
                          <Tooltip title="Built-in role — cannot be deleted">
                            <AdminPanelSettingsIcon sx={{ fontSize: 15, color: 'warning.main' }} />
                          </Tooltip>
                        )}
                        {role.isDefault && <Chip size="small" label="default" sx={{ height: 17 }} />}
                      </Stack>
                    }
                    secondary={
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        {role.permissions.length} permissions · {role.userCount} user
                        {role.userCount === 1 ? '' : 's'}
                      </Typography>
                    }
                  />
                </ListItemButton>
              ))}
            </List>
          </Paper>

          {/* Detail + matrix */}
          {selected && (
            <Stack spacing={2} sx={{ flex: 1, minWidth: 0 }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.5}
                justifyContent="space-between"
                alignItems={{ xs: 'stretch', sm: 'flex-start' }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="h6">{selected.name}</Typography>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {selected.description || 'No description'}
                  </Typography>
                  <Stack direction="row" spacing={0.75} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                    <Chip
                      size="small"
                      color="primary"
                      icon={<SecurityIcon />}
                      label={`${draft.length} permissions`}
                    />
                    {selected.systemRole && (
                      <Chip size="small" color="warning" label="System role" />
                    )}
                    {parent && (
                      <Chip size="small" variant="outlined" label={`inherits ${parent.name}`} />
                    )}
                    <Chip size="small" variant="outlined" label={`${selected.userCount} users`} />
                  </Stack>
                </Box>

                <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
                  <Tooltip title="Edit name, description and inheritance">
                    <span>
                      <IconButton size="small" disabled={saving} onClick={() => openEdit(selected)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Button
                    size="small"
                    startIcon={<SaveIcon />}
                    disabled={!dirty || saving || locked}
                    onClick={savePermissions}
                  >
                    Save
                  </Button>
                  <Tooltip
                    title={
                      selected.systemRole
                        ? 'System roles cannot be deleted'
                        : selected.userCount > 0
                          ? 'Reassign its users first'
                          : 'Delete this role'
                    }
                  >
                    <span>
                      <IconButton
                        size="small"
                        color="error"
                        disabled={selected.systemRole || selected.userCount > 0 || saving}
                        onClick={() => setConfirmDelete(selected)}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                </Stack>
              </Stack>

              {locked && (
                <Alert severity="info">
                  The administrator role always holds every permission, including any added by a
                  future release. Its grants cannot be reduced.
                </Alert>
              )}
              {dirty && !locked && (
                <Alert severity="warning">
                  Unsaved permission changes. Save to apply them to {selected.userCount} user
                  {selected.userCount === 1 ? '' : 's'}.
                </Alert>
              )}

              <TextField
                size="small"
                placeholder="Filter permissions…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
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

              <Box sx={{ maxHeight: 420, overflowY: 'auto', pr: 0.5 }}>
                {Object.keys(grouped).length === 0 ? (
                  <EmptyState
                    title="No permissions match"
                    description="Try a different search term."
                    dense
                  />
                ) : (
                  <Stack spacing={2}>
                    {Object.entries(grouped).map(([resource, items]) => (
                      <Box key={resource}>
                        <Typography
                          variant="caption"
                          sx={{
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.06em',
                            color: 'text.disabled',
                          }}
                        >
                          {resource}
                        </Typography>
                        <Box
                          sx={{
                            display: 'grid',
                            gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' },
                            gap: 1,
                            mt: 0.75,
                          }}
                        >
                          {items.map((permission) => {
                            const fromParent = inherited.has(permission.permissionId);
                            const checked = draft.includes(permission.permissionId) || fromParent;
                            return (
                              <Paper
                                key={permission.permissionId}
                                variant="outlined"
                                sx={{ px: 1.5, py: 1, display: 'flex', alignItems: 'center', gap: 1 }}
                              >
                                <Tooltip
                                  title={
                                    fromParent
                                      ? `Inherited from ${parent?.name} — remove the inheritance to change it`
                                      : locked
                                        ? 'The administrator role cannot be reduced'
                                        : ''
                                  }
                                >
                                  <span>
                                    <Switch
                                      size="small"
                                      checked={checked}
                                      disabled={fromParent || locked || saving}
                                      onChange={() => toggle(permission.permissionId)}
                                    />
                                  </span>
                                </Tooltip>
                                <Box sx={{ minWidth: 0, flex: 1 }}>
                                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                    {permission.action}
                                  </Typography>
                                  <Typography
                                    variant="caption"
                                    sx={{ color: 'text.disabled', display: 'block' }}
                                  >
                                    {permission.description}
                                  </Typography>
                                </Box>
                              </Paper>
                            );
                          })}
                        </Box>
                      </Box>
                    ))}
                  </Stack>
                )}
              </Box>
            </Stack>
          )}
        </Stack>
      )}

      {/* Create / edit */}
      <Dialog
        open={editorOpen}
        onClose={saving ? undefined : () => setEditorOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle component="div">
          <Typography variant="h6">{editing ? `Edit ${editing.name}` : 'Create a role'}</Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            {editing?.systemRole && (
              <Alert severity="info">
                This is a built-in role. Its name and description can be changed, but it cannot be
                deleted{editing.roleId === 'admin' ? ', and its permissions cannot be reduced' : ''}.
              </Alert>
            )}
            <TextField
              label="Name"
              fullWidth
              autoFocus
              value={form.name}
              helperText={
                editing
                  ? `Display name only — the identifier “${editing.roleId}” is fixed, so existing assignments keep working.`
                  : 'A URL-safe identifier is derived from this and cannot change later.'
              }
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
            <TextField
              label="Description"
              fullWidth
              multiline
              minRows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
            <TextField
              select
              label="Inherits from"
              fullWidth
              value={form.inheritsFrom ?? ''}
              helperText="Grants of the parent role are included automatically."
              onChange={(e) => setForm((f) => ({ ...f, inheritsFrom: e.target.value || null }))}
            >
              <MenuItem value="">No inheritance</MenuItem>
              {roles
                // A role inheriting from itself is refused by the backend, so
                // don't offer it.
                .filter((role) => role.roleId !== editing?.roleId)
                .map((role) => (
                  <MenuItem key={role.roleId} value={role.roleId}>
                    {role.name}
                  </MenuItem>
                ))}
            </TextField>
            <Stack direction="row" alignItems="center" spacing={1}>
              <Switch
                checked={form.isDefault ?? false}
                onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
              />
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  Default role
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                  Assigned to new accounts when none is chosen. Only one role can be the default.
                </Typography>
              </Box>
            </Stack>
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setEditorOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submitRole} disabled={saving || form.name.trim().length < 2}>
            {editing ? 'Save changes' : 'Create role'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete this role?"
        message={`“${confirmDelete?.name}” will be removed. This cannot be undone.`}
        confirmLabel="Delete role"
        destructive
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return;
          try {
            await onDelete(confirmDelete.roleId);
            enqueueSnackbar(`Role “${confirmDelete.name}” deleted`, { variant: 'info' });
          } catch (err) {
            enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', {
              variant: 'error',
            });
          } finally {
            setConfirmDelete(null);
          }
        }}
      />
    </PanelCard>
  );
}
