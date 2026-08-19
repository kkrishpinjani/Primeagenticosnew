'use client';

import * as React from 'react';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import GavelIcon from '@mui/icons-material/Gavel';
import {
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
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { EnforcementMode, PolicyCategory, PolicyStatus, SecurityPolicy } from '@/types/security';

interface SecurityPolicyManagerProps {
  policies: SecurityPolicy[];
  onCreate(policy: Partial<SecurityPolicy>): Promise<void>;
  onUpdate(policyId: string, policy: Partial<SecurityPolicy>): Promise<void>;
  onDelete(policyId: string): Promise<void>;
}

const CATEGORIES: PolicyCategory[] = [
  'Prompt Security',
  'Model Security',
  'MCP Security',
  'Data Security',
  'Access Control',
  'Runtime Security',
];
const MODES: EnforcementMode[] = ['Monitor', 'Enforce', 'Block'];
const STATUSES: PolicyStatus[] = ['Draft', 'Review', 'Approved', 'Published', 'Retired'];

const EMPTY_POLICY: Partial<SecurityPolicy> = {
  name: '',
  description: '',
  category: 'Prompt Security',
  enforcementMode: 'Monitor',
  version: '1.0.0',
  owner: '',
  status: 'Draft',
  exceptions: [],
  complianceMapping: [],
};

function statusColor(status: PolicyStatus): 'default' | 'info' | 'warning' | 'success' {
  switch (status) {
    case 'Published':
      return 'success';
    case 'Approved':
      return 'info';
    case 'Review':
      return 'warning';
    default:
      return 'default';
  }
}

function modeColor(mode: EnforcementMode): 'default' | 'warning' | 'error' {
  if (mode === 'Block') return 'error';
  if (mode === 'Enforce') return 'warning';
  return 'default';
}

export default function SecurityPolicyManager({ policies, onCreate, onUpdate, onDelete }: SecurityPolicyManagerProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<SecurityPolicy>>(EMPTY_POLICY);
  const [exceptionsInput, setExceptionsInput] = React.useState('');
  const [complianceInput, setComplianceInput] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const published = policies.filter((p) => p.status === 'Published').length;
  const enforcing = policies.filter((p) => p.enforcementMode !== 'Monitor').length;

  function openCreate() {
    setEditing(EMPTY_POLICY);
    setExceptionsInput('');
    setComplianceInput('');
    setDialogOpen(true);
  }

  function openEdit(policy: SecurityPolicy) {
    setEditing(policy);
    setExceptionsInput(policy.exceptions.join(', '));
    setComplianceInput(policy.complianceMapping.join(', '));
    setDialogOpen(true);
  }

  async function save() {
    setBusy(true);
    try {
      const payload: Partial<SecurityPolicy> = {
        ...editing,
        exceptions: exceptionsInput.split(',').map((s) => s.trim()).filter(Boolean),
        complianceMapping: complianceInput.split(',').map((s) => s.trim()).filter(Boolean),
      };
      if (editing.policyId) {
        await onUpdate(editing.policyId, payload);
      } else {
        await onCreate(payload);
      }
      setDialogOpen(false);
      setEditing(EMPTY_POLICY);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Typography variant="h6">AI Security Policy Center</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
          New Policy
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 6, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{policies.length}</Typography>
            <Typography>Policies</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{published}</Typography>
            <Typography>Published</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{enforcing}</Typography>
            <Typography>Enforcing / Blocking</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Policy Register</Typography>
          <Divider sx={{ my: 2 }} />
          {policies.length === 0 ? (
            <EmptyState
              title="No security policies yet"
              description="Define enforcement rules for prompts, models, MCP connections, and data access."
              dense
              action={{ label: 'New Policy', onClick: openCreate }}
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Enforcement</TableCell>
                  <TableCell>Version</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Compliance</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {policies.map((policy) => (
                  <TableRow key={policy.policyId} hover>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <GavelIcon fontSize="small" color="action" />
                        <Typography fontWeight={700}>{policy.name}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={policy.category} />
                    </TableCell>
                    <TableCell>
                      <Chip size="small" color={modeColor(policy.enforcementMode)} label={policy.enforcementMode} />
                    </TableCell>
                    <TableCell>{policy.version}</TableCell>
                    <TableCell>{policy.owner || '—'}</TableCell>
                    <TableCell>
                      <Chip size="small" color={statusColor(policy.status)} label={policy.status} />
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                        {policy.complianceMapping.length === 0
                          ? '—'
                          : policy.complianceMapping.map((c) => <Chip key={c} size="small" variant="outlined" label={c} />)}
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <IconButton size="small" onClick={() => openEdit(policy)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" onClick={() => void onDelete(policy.policyId)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} maxWidth="sm" fullWidth onClose={() => setDialogOpen(false)}>
        <DialogTitle>{editing.policyId ? 'Edit Security Policy' : 'New Security Policy'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField label="Policy Name" value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            <TextField
              label="Description"
              multiline
              rows={2}
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                select
                fullWidth
                label="Category"
                value={editing.category ?? 'Prompt Security'}
                onChange={(e) => setEditing({ ...editing, category: e.target.value as PolicyCategory })}
              >
                {CATEGORIES.map((c) => (
                  <MenuItem key={c} value={c}>
                    {c}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                fullWidth
                label="Enforcement Mode"
                value={editing.enforcementMode ?? 'Monitor'}
                onChange={(e) => setEditing({ ...editing, enforcementMode: e.target.value as EnforcementMode })}
              >
                {MODES.map((m) => (
                  <MenuItem key={m} value={m}>
                    {m}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                label="Owner"
                value={editing.owner ?? ''}
                onChange={(e) => setEditing({ ...editing, owner: e.target.value })}
              />
              <TextField
                fullWidth
                label="Version"
                value={editing.version ?? '1.0.0'}
                onChange={(e) => setEditing({ ...editing, version: e.target.value })}
              />
            </Stack>
            <TextField
              select
              label="Status"
              value={editing.status ?? 'Draft'}
              onChange={(e) => setEditing({ ...editing, status: e.target.value as PolicyStatus })}
            >
              {STATUSES.map((s) => (
                <MenuItem key={s} value={s}>
                  {s}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Exceptions"
              placeholder="comma, separated, exceptions"
              value={exceptionsInput}
              onChange={(e) => setExceptionsInput(e.target.value)}
            />
            <TextField
              label="Compliance Mapping"
              placeholder="e.g. NIST AI RMF, ISO/IEC 42001"
              value={complianceInput}
              onChange={(e) => setComplianceInput(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy || !(editing.name ?? '').trim()} onClick={() => void save()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
