'use client';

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
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import CloseIcon from '@mui/icons-material/Close';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import ScheduleIcon from '@mui/icons-material/ScheduleOutlined';

import { MONO_STACK } from '@/theme/theme';
import type { Approval, ApprovalStatus, Priority } from '@/types/workflow';

export type ApprovalAction = 'approve' | 'reject' | 'escalate';

const PRIORITY_COLOR: Record<Priority, 'default' | 'info' | 'warning' | 'error'> = {
  Low: 'default',
  Medium: 'info',
  High: 'warning',
  Critical: 'error',
};

const STATUS_COLOR: Record<ApprovalStatus, 'warning' | 'success' | 'error' | 'secondary'> = {
  Pending: 'warning',
  Approved: 'success',
  Rejected: 'error',
  Escalated: 'secondary',
};

const ACTION_COPY: Record<ApprovalAction, { title: string; verb: string; hint: string }> = {
  approve: {
    title: 'Approve request',
    verb: 'Approve',
    hint: 'If this gate belongs to a workflow, the paused run resumes immediately.',
  },
  reject: {
    title: 'Reject request',
    verb: 'Reject',
    hint: 'The linked workflow run will be cancelled and no further nodes execute.',
  },
  escalate: {
    title: 'Escalate request',
    verb: 'Escalate',
    hint: 'The item stays open, moves to Critical priority and the SLA window shortens.',
  },
};

export interface ApprovalDialogProps {
  open: boolean;
  approval: Approval | null;
  /** Preselects the action; the reviewer can still pick a different one. */
  action?: ApprovalAction;
  loading?: boolean;
  onClose: () => void;
  onDecide: (approvalId: string, action: ApprovalAction, note: string) => Promise<void> | void;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

/**
 * Full-context human decision on one approval.
 *
 * Shows everything the reviewer needs — description, requester, risk, SLA and
 * the decision payload — then captures a note that is written to the audit
 * trail alongside the outcome.
 */
export default function ApprovalDialog({
  open,
  approval,
  action = 'approve',
  loading = false,
  onClose,
  onDecide,
}: ApprovalDialogProps) {
  const [note, setNote] = React.useState('');

  // Clear the note whenever a new review begins, so one decision's rationale
  // never leaks onto the next.
  React.useEffect(() => {
    if (open) setNote('');
  }, [open, approval?.approvalId]);

  if (!approval) return null;

  const decided = approval.status === 'Approved' || approval.status === 'Rejected';
  const copy = ACTION_COPY[action];

  const decide = (which: ApprovalAction) => onDecide(approval.approvalId, which, note.trim());

  return (
    <Dialog open={open} onClose={loading ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle component="div">
        <Stack direction="row" spacing={1} alignItems="flex-start">
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h6">{copy.title}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {approval.title}
            </Typography>
          </Box>
          <Chip
            size="small"
            variant="outlined"
            color={STATUS_COLOR[approval.status]}
            label={approval.status}
          />
        </Stack>
      </DialogTitle>
      <Divider />

      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {decided ? (
            <Alert severity="info">
              Already {approval.status.toLowerCase()}
              {approval.decidedBy ? ` by ${approval.decidedBy}` : ''}
              {approval.decisionNote ? ` — “${approval.decisionNote}”` : ''}.
            </Alert>
          ) : (
            <Alert severity="info">{copy.hint}</Alert>
          )}

          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {approval.description}
          </Typography>

          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
            <Chip size="small" color={PRIORITY_COLOR[approval.priority]} label={approval.priority} />
            <Chip size="small" variant="outlined" label={approval.category} />
            <Chip size="small" variant="outlined" label={`Risk ${approval.riskScore}`} />
            {approval.runId && (
              <Chip size="small" variant="outlined" color="primary" label="Workflow gate" />
            )}
          </Stack>

          <Divider />

          <Stack spacing={0.75}>
            <Stack direction="row" spacing={1} alignItems="center">
              <PersonOutlineIcon fontSize="small" sx={{ color: 'text.disabled' }} />
              <Typography variant="body2">{approval.requester}</Typography>
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center">
              <ScheduleIcon fontSize="small" sx={{ color: 'text.disabled' }} />
              <Typography variant="body2">{formatTimestamp(approval.createdAt)}</Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: 'text.disabled', fontFamily: MONO_STACK }}>
              {approval.approvalId}
              {approval.runId ? ` · run ${approval.runId}` : ''}
            </Typography>
          </Stack>

          {/* Decision payload — the facts being signed off on. */}
          {Object.keys(approval.payload).length > 0 && (
            <Box
              sx={(t) => ({
                borderRadius: 2,
                border: 1,
                borderColor: t.vars.palette.divider,
                bgcolor: t.vars.palette.agentic.surfaceHover,
                px: 1.5,
                py: 1,
              })}
            >
              <Stack spacing={0.5}>
                {Object.entries(approval.payload).map(([key, value]) => (
                  <Stack key={key} direction="row" spacing={1} justifyContent="space-between">
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      {key}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 650, maxWidth: '60%', textAlign: 'right' }}
                    >
                      {String(value)}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </Box>
          )}

          {!decided && (
            <TextField
              label="Decision note"
              fullWidth
              multiline
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Recorded on the audit trail and shown on the workflow step."
              autoFocus
            />
          )}
        </Stack>
      </DialogContent>

      <Divider />
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button variant="text" onClick={onClose} disabled={loading}>
          {decided ? 'Close' : 'Cancel'}
        </Button>

        {!decided && (
          <>
            {approval.status !== 'Escalated' && (
              <Button
                variant="outlined"
                color="warning"
                startIcon={<ArrowUpwardIcon />}
                onClick={() => decide('escalate')}
                disabled={loading}
              >
                Escalate
              </Button>
            )}
            <Button
              variant="outlined"
              color="error"
              startIcon={<CloseIcon />}
              onClick={() => decide('reject')}
              disabled={loading}
            >
              Reject
            </Button>
            <Button
              color="success"
              startIcon={<CheckCircleOutlineIcon />}
              onClick={() => decide('approve')}
              disabled={loading}
            >
              {loading ? 'Submitting…' : 'Approve'}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}
