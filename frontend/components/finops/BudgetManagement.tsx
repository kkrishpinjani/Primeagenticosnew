'use client';

import * as React from 'react';
import AddIcon from '@mui/icons-material/Add';
import BusinessIcon from '@mui/icons-material/Business';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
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
  LinearProgress,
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
import type { BillingPeriod, Budget, ChargebackRecord } from '@/types/finops';

interface BudgetManagementProps {
  budgets: Budget[];
  chargebacks: ChargebackRecord[];
  onCreate(budget: Partial<Budget>): Promise<void>;
  onUpdate(budgetId: string, budget: Partial<Budget>): Promise<void>;
  onDelete(budgetId: string): Promise<void>;
}

const PERIODS: BillingPeriod[] = ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Yearly'];

const EMPTY_BUDGET: Partial<Budget> = {
  name: '',
  owner: '',
  period: 'Monthly',
  allocatedAmount: 0,
  alertThresholdPercent: 80,
};

export default function BudgetManagement({ budgets, chargebacks, onCreate, onUpdate, onDelete }: BudgetManagementProps) {
  const [editing, setEditing] = React.useState<Partial<Budget>>(EMPTY_BUDGET);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  async function save() {
    setBusy(true);
    try {
      if (editing.budgetId) {
        await onUpdate(editing.budgetId, editing);
      } else {
        await onCreate(editing);
      }
      setOpen(false);
      setEditing(EMPTY_BUDGET);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Budget Management</Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => {
            setEditing(EMPTY_BUDGET);
            setOpen(true);
          }}
        >
          New Budget
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{budgets.length}</Typography>
            <Typography>Active Budgets</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{budgets.filter((b) => b.status === 'Warning').length}</Typography>
            <Typography>Warning</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{budgets.filter((b) => b.status === 'Exceeded').length}</Typography>
            <Typography>Exceeded</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Budget Register</Typography>
          <Divider sx={{ my: 2 }} />
          {budgets.length === 0 ? (
            <EmptyState title="No budgets yet" description="Create a budget to start tracking AI spend against a real allocation." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell>Period</TableCell>
                  <TableCell>Budget</TableCell>
                  <TableCell>Spent</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Usage</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {budgets.map((budget) => {
                  const percent = budget.allocatedAmount === 0 ? 0 : (budget.spentAmount / budget.allocatedAmount) * 100;
                  return (
                    <TableRow key={budget.budgetId}>
                      <TableCell>
                        <Typography fontWeight={700}>{budget.name}</Typography>
                      </TableCell>
                      <TableCell>{budget.owner}</TableCell>
                      <TableCell>{budget.period}</TableCell>
                      <TableCell>${budget.allocatedAmount}</TableCell>
                      <TableCell>${budget.spentAmount}</TableCell>
                      <TableCell>
                        <Chip
                          color={budget.status === 'Healthy' ? 'success' : budget.status === 'Warning' ? 'warning' : 'error'}
                          label={budget.status}
                        />
                      </TableCell>
                      <TableCell width={220}>
                        <LinearProgress variant="determinate" value={Math.min(percent, 100)} />
                        <Typography variant="caption">{percent.toFixed(1)}%</Typography>
                      </TableCell>
                      <TableCell align="right">
                        <IconButton
                          onClick={() => {
                            setEditing(budget);
                            setOpen(true);
                          }}
                        >
                          <EditIcon />
                        </IconButton>
                        <IconButton color="error" onClick={() => void onDelete(budget.budgetId)}>
                          <DeleteIcon />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Chargeback / Showback</Typography>
          <Divider sx={{ my: 2 }} />
          {chargebacks.length === 0 ? (
            <EmptyState title="No chargeback data yet" description="Chargeback records are grouped live from real per-model usage." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Provider (Business Unit)</TableCell>
                  <TableCell>Model (Project)</TableCell>
                  <TableCell>Requests</TableCell>
                  <TableCell>Tokens</TableCell>
                  <TableCell>Cost</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {chargebacks.map((record) => (
                  <TableRow key={record.recordId}>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <BusinessIcon fontSize="small" />
                        <Typography>{record.businessUnit}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>{record.project}</TableCell>
                    <TableCell>{record.requests.toLocaleString()}</TableCell>
                    <TableCell>{record.tokens.toLocaleString()}</TableCell>
                    <TableCell>${record.cost.toFixed(2)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} maxWidth="sm" fullWidth onClose={() => setOpen(false)}>
        <DialogTitle>{editing.budgetId ? 'Edit Budget' : 'Budget'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              label="Budget Name"
              value={editing.name ?? ''}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
            <TextField label="Owner" value={editing.owner ?? ''} onChange={(e) => setEditing({ ...editing, owner: e.target.value })} />
            <TextField
              select
              label="Billing Period"
              value={editing.period ?? 'Monthly'}
              onChange={(e) => setEditing({ ...editing, period: e.target.value as BillingPeriod })}
            >
              {PERIODS.map((period) => (
                <MenuItem key={period} value={period}>
                  {period}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              type="number"
              label="Allocated Budget"
              value={editing.allocatedAmount ?? 0}
              onChange={(e) => setEditing({ ...editing, allocatedAmount: Number(e.target.value) })}
            />
            <TextField
              type="number"
              label="Alert Threshold %"
              value={editing.alertThresholdPercent ?? 80}
              onChange={(e) => setEditing({ ...editing, alertThresholdPercent: Number(e.target.value) })}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={() => void save()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2}>
          <WarningAmberIcon color="warning" />
          <Box>
            <Typography fontWeight={700}>Budget Governance</Typography>
            <Typography color="text.secondary">
              Configure budgets with alert thresholds, monitor spending, and use chargeback/showback to improve
              AI cost accountability. Every budget measures against this platform's real total spend — there is
              currently no per-team scoping dimension to split it further.
            </Typography>
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
