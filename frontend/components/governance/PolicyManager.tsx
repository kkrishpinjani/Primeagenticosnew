'use client';

import * as React from 'react';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import PolicyIcon from '@mui/icons-material/Policy';
import SearchIcon from '@mui/icons-material/Search';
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
  InputAdornment,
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
import type { GovernancePolicy, PolicyStatus } from '@/types/governance';

interface PolicyManagerProps {
  policies: GovernancePolicy[];
  onCreate(policy: Partial<GovernancePolicy>): Promise<void>;
  onUpdate(policyId: string, policy: Partial<GovernancePolicy>): Promise<void>;
  onDelete(policyId: string): Promise<void>;
}

const EMPTY_POLICY: Partial<GovernancePolicy> = {
  name: '',
  description: '',
  category: 'General',
  version: '1.0.0',
  owner: '',
  status: 'Draft',
};

const POLICY_STATUSES: PolicyStatus[] = ['Draft', 'Review', 'Approved', 'Published', 'Retired'];

function statusColor(status: PolicyStatus): 'success' | 'warning' | 'default' | 'primary' {
  switch (status) {
    case 'Published':
      return 'success';
    case 'Review':
      return 'warning';
    case 'Retired':
      return 'default';
    default:
      return 'primary';
  }
}

export default function PolicyManager({ policies, onCreate, onUpdate, onDelete }: PolicyManagerProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<GovernancePolicy>>(EMPTY_POLICY);
  const [search, setSearch] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const filteredPolicies = React.useMemo(() => {
    const q = search.toLowerCase();
    return policies.filter(
      (policy) =>
        policy.name.toLowerCase().includes(q) ||
        policy.category.toLowerCase().includes(q) ||
        policy.owner.toLowerCase().includes(q),
    );
  }, [policies, search]);

  async function savePolicy() {
    setBusy(true);
    try {
      if (editing.policyId) {
        await onUpdate(editing.policyId, editing);
      } else {
        await onCreate(editing);
      }
      setEditing(EMPTY_POLICY);
      setDialogOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">AI Policy Manager</Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => {
            setEditing(EMPTY_POLICY);
            setDialogOpen(true);
          }}
        >
          New Policy
        </Button>
      </Box>

      <TextField
        placeholder="Search policies"
        fullWidth
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon />
            </InputAdornment>
          ),
        }}
      />

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{policies.length}</Typography>
            <Typography>Policies</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{policies.filter((p) => p.status === 'Published').length}</Typography>
            <Typography>Published</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{policies.filter((p) => p.status === 'Review').length}</Typography>
            <Typography>In Review</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{new Set(policies.map((p) => p.category)).size}</Typography>
            <Typography>Categories</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Governance Policies</Typography>
          <Divider sx={{ my: 2 }} />
          {filteredPolicies.length === 0 ? (
            <EmptyState
              title="No policies yet"
              description="Author your first AI governance policy to start building the register."
              dense
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Policy</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Version</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Review Date</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredPolicies.map((policy) => (
                  <TableRow key={policy.policyId}>
                    <TableCell>
                      <Stack>
                        <Typography fontWeight={700}>{policy.name}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {policy.description}
                        </Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>{policy.category}</TableCell>
                    <TableCell>{policy.version}</TableCell>
                    <TableCell>{policy.owner}</TableCell>
                    <TableCell>
                      <Chip icon={<PolicyIcon />} label={policy.status} color={statusColor(policy.status)} />
                    </TableCell>
                    <TableCell>{policy.reviewDate ?? '-'}</TableCell>
                    <TableCell align="right">
                      <IconButton
                        onClick={() => {
                          setEditing(policy);
                          setDialogOpen(true);
                        }}
                      >
                        <EditIcon />
                      </IconButton>
                      <IconButton color="error" onClick={() => void onDelete(policy.policyId)}>
                        <DeleteIcon />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} maxWidth="md" fullWidth onClose={() => setDialogOpen(false)}>
        <DialogTitle>{editing.policyId ? 'Edit Policy' : 'Governance Policy'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              label="Policy Name"
              value={editing.name ?? ''}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
            <TextField
              label="Description"
              multiline
              rows={4}
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
            />
            <TextField
              label="Category"
              value={editing.category ?? ''}
              onChange={(e) => setEditing({ ...editing, category: e.target.value })}
            />
            <TextField
              label="Owner"
              value={editing.owner ?? ''}
              onChange={(e) => setEditing({ ...editing, owner: e.target.value })}
            />
            <TextField
              select
              label="Status"
              value={editing.status ?? 'Draft'}
              onChange={(e) => setEditing({ ...editing, status: e.target.value as PolicyStatus })}
            >
              {POLICY_STATUSES.map((status) => (
                <MenuItem key={status} value={status}>
                  {status}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Review Date"
              type="date"
              InputLabelProps={{ shrink: true }}
              value={editing.reviewDate ?? ''}
              onChange={(e) => setEditing({ ...editing, reviewDate: e.target.value || null })}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={() => void savePolicy()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
