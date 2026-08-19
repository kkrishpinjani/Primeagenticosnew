'use client';

import * as React from 'react';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import CancelIcon from '@mui/icons-material/Cancel';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PendingIcon from '@mui/icons-material/Pending';
import PersonIcon from '@mui/icons-material/Person';
import {
  Alert,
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
import type { ModelApproval, ModelCard } from '@/types/governance';

interface ModelApprovalWorkflowProps {
  approvals: ModelApproval[];
  modelCards: ModelCard[];
  onApprove(approvalId: string): Promise<void>;
  onReject(approvalId: string, comments: string): Promise<void>;
}

export default function ModelApprovalWorkflow({
  approvals,
  modelCards,
  onApprove,
  onReject,
}: ModelApprovalWorkflowProps) {
  const [rejectDialog, setRejectDialog] = React.useState(false);
  const [rejectionReason, setRejectionReason] = React.useState('');
  const [selected, setSelected] = React.useState<ModelApproval | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const pending = approvals.filter((approval) => approval.status === 'Pending');
  const approved = approvals.filter((approval) => approval.status === 'Approved');
  const rejected = approvals.filter((approval) => approval.status === 'Rejected');

  async function approve(approval: ModelApproval) {
    setBusy(approval.approvalId);
    try {
      await onApprove(approval.approvalId);
    } finally {
      setBusy(null);
    }
  }

  async function reject() {
    if (!selected) return;
    setBusy(selected.approvalId);
    try {
      await onReject(selected.approvalId, rejectionReason);
      setRejectDialog(false);
      setSelected(null);
      setRejectionReason('');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Model Approval Workflow</Typography>
        <Chip icon={<AssignmentTurnedInIcon />} label="Deployment Governance" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{approvals.length}</Typography>
            <Typography>Total Requests</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{pending.length}</Typography>
            <Typography>Pending</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{approved.length}</Typography>
            <Typography>Approved</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{rejected.length}</Typography>
            <Typography>Rejected</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Approval Queue</Typography>
          <Divider sx={{ my: 2 }} />
          {approvals.length === 0 ? (
            <EmptyState
              title="No approval requests"
              description="Register a model in LLMOps to open a governance approval gate."
              dense
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Model</TableCell>
                  <TableCell>Requested By</TableCell>
                  <TableCell>Reviewer</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Requested</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {approvals.map((approval) => {
                  const card = modelCards.find((c) => c.modelCardId === approval.modelId);
                  return (
                    <TableRow key={approval.approvalId}>
                      <TableCell>
                        <Stack>
                          <Typography fontWeight={700}>{approval.modelName || approval.modelId}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {approval.modelProvider || card?.provider}
                          </Typography>
                        </Stack>
                      </TableCell>
                      <TableCell>{approval.requestedBy}</TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <PersonIcon fontSize="small" />
                          <Typography>{approval.reviewer ?? '-'}</Typography>
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Chip
                          icon={
                            approval.status === 'Approved' ? (
                              <CheckCircleIcon />
                            ) : approval.status === 'Rejected' ? (
                              <CancelIcon />
                            ) : (
                              <PendingIcon />
                            )
                          }
                          label={approval.status}
                          color={
                            approval.status === 'Approved'
                              ? 'success'
                              : approval.status === 'Rejected'
                                ? 'error'
                                : 'warning'
                          }
                        />
                      </TableCell>
                      <TableCell>{new Date(approval.requestedAt).toLocaleString()}</TableCell>
                      <TableCell align="right">
                        {approval.status === 'Pending' && (
                          <Stack direction="row" spacing={1} justifyContent="flex-end">
                            <Button
                              color="success"
                              disabled={busy === approval.approvalId}
                              onClick={() => void approve(approval)}
                            >
                              Approve
                            </Button>
                            <Button
                              color="error"
                              disabled={busy === approval.approvalId}
                              onClick={() => {
                                setSelected(approval);
                                setRejectDialog(true);
                              }}
                            >
                              Reject
                            </Button>
                          </Stack>
                        )}
                        {approval.status !== 'Pending' && approval.comments && (
                          <Typography variant="caption" color="text.secondary">
                            {approval.comments}
                          </Typography>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom>
          Production Deployment Gates
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Chip label="Evaluation Complete" />
          <Chip label="Risk Assessment" />
          <Chip label="Policy Compliance" />
          <Chip label="Security Review" />
          <Chip label="Legal Review" />
          <Chip label="Human Approval" />
          <Chip label="Executive Approval" />
          <Chip label="LLMOps Promotion" />
        </Stack>
      </Paper>

      <Alert severity="info">
        Production deployment should only proceed after evaluation, risk assessment, policy compliance, and
        governance approvals have been successfully completed.
      </Alert>

      <Dialog open={rejectDialog} maxWidth="sm" fullWidth onClose={() => setRejectDialog(false)}>
        <DialogTitle>Reject Approval Request</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              multiline
              rows={5}
              label="Reason"
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejectDialog(false)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void reject()}>
            Reject
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
