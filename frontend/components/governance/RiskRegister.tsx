'use client';

import * as React from 'react';
import AddIcon from '@mui/icons-material/Add';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import SearchIcon from '@mui/icons-material/Search';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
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
import type { Risk, RiskLikelihood, RiskSeverity } from '@/types/governance';

interface RiskRegisterProps {
  risks: Risk[];
  onCreate(risk: Partial<Risk>): Promise<void>;
  onUpdate(riskId: string, risk: Partial<Risk>): Promise<void>;
  onDelete(riskId: string): Promise<void>;
}

const EMPTY_RISK: Partial<Risk> = {
  title: '',
  description: '',
  category: '',
  severity: 'Medium',
  likelihood: 'Possible',
  owner: '',
  mitigationPlan: '',
  status: 'Open',
};

const SEVERITIES: RiskSeverity[] = ['Low', 'Medium', 'High', 'Critical'];
const LIKELIHOODS: RiskLikelihood[] = ['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost Certain'];
const STATUSES = ['Open', 'Mitigated', 'Accepted', 'Closed'] as const;

function severityColor(severity: RiskSeverity): 'success' | 'warning' | 'error' {
  switch (severity) {
    case 'Low':
      return 'success';
    case 'Medium':
      return 'warning';
    case 'High':
    case 'Critical':
      return 'error';
  }
}

export default function RiskRegister({ risks, onCreate, onUpdate, onDelete }: RiskRegisterProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<Risk>>(EMPTY_RISK);
  const [search, setSearch] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const filtered = React.useMemo(() => {
    const q = search.toLowerCase();
    return risks.filter(
      (risk) =>
        risk.title.toLowerCase().includes(q) ||
        risk.category.toLowerCase().includes(q) ||
        risk.owner.toLowerCase().includes(q),
    );
  }, [risks, search]);

  async function saveRisk() {
    setBusy(true);
    try {
      if (editing.riskId) {
        await onUpdate(editing.riskId, editing);
      } else {
        await onCreate(editing);
      }
      setEditing(EMPTY_RISK);
      setDialogOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">AI Risk Register</Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => {
            setEditing(EMPTY_RISK);
            setDialogOpen(true);
          }}
        >
          New Risk
        </Button>
      </Box>

      <TextField
        fullWidth
        placeholder="Search risks"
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
            <Typography variant="h4">{risks.length}</Typography>
            <Typography>Total Risks</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{risks.filter((risk) => risk.status === 'Open').length}</Typography>
            <Typography>Open Risks</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{risks.filter((risk) => risk.severity === 'Critical').length}</Typography>
            <Typography>Critical</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{risks.filter((risk) => risk.status === 'Mitigated').length}</Typography>
            <Typography>Mitigated</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Registered Risks</Typography>
          <Divider sx={{ my: 2 }} />
          {filtered.length === 0 ? (
            <EmptyState
              title="No risks logged"
              description="Register your first AI risk to start tracking mitigation."
              dense
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Risk</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Severity</TableCell>
                  <TableCell>Likelihood</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((risk) => (
                  <TableRow key={risk.riskId}>
                    <TableCell>
                      <Stack>
                        <Typography fontWeight={700}>{risk.title}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {risk.description}
                        </Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>{risk.category}</TableCell>
                    <TableCell>
                      <Chip color={severityColor(risk.severity)} icon={<WarningAmberIcon />} label={risk.severity} />
                    </TableCell>
                    <TableCell>{risk.likelihood}</TableCell>
                    <TableCell>{risk.owner}</TableCell>
                    <TableCell>
                      <Chip icon={<AssignmentTurnedInIcon />} label={risk.status} />
                    </TableCell>
                    <TableCell align="right">
                      <IconButton
                        onClick={() => {
                          setEditing(risk);
                          setDialogOpen(true);
                        }}
                      >
                        <EditIcon />
                      </IconButton>
                      <IconButton color="error" onClick={() => void onDelete(risk.riskId)}>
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
        <DialogTitle>{editing.riskId ? 'Edit Risk' : 'AI Risk'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              label="Risk Title"
              value={editing.title ?? ''}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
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
              label="Severity"
              value={editing.severity ?? 'Medium'}
              onChange={(e) => setEditing({ ...editing, severity: e.target.value as RiskSeverity })}
            >
              {SEVERITIES.map((level) => (
                <MenuItem key={level} value={level}>
                  {level}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Likelihood"
              value={editing.likelihood ?? 'Possible'}
              onChange={(e) => setEditing({ ...editing, likelihood: e.target.value as RiskLikelihood })}
            >
              {LIKELIHOODS.map((level) => (
                <MenuItem key={level} value={level}>
                  {level}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Status"
              value={editing.status ?? 'Open'}
              onChange={(e) => setEditing({ ...editing, status: e.target.value as Risk['status'] })}
            >
              {STATUSES.map((status) => (
                <MenuItem key={status} value={status}>
                  {status}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Mitigation Plan"
              multiline
              rows={3}
              value={editing.mitigationPlan ?? ''}
              onChange={(e) => setEditing({ ...editing, mitigationPlan: e.target.value })}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={() => void saveRisk()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
