'use client';

import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import { motion } from 'framer-motion';

import type { Approval, Priority } from '@/types/workflow';

const PRIORITY_COLOR: Record<Priority, 'default' | 'info' | 'warning' | 'error'> = {
  Low: 'default',
  Medium: 'info',
  High: 'warning',
  Critical: 'error',
};

const STATUS_COLOR = {
  Pending: 'warning',
  Approved: 'success',
  Rejected: 'error',
  Escalated: 'secondary',
} as const;

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** Fraction of the SLA window already consumed, 0–1. */
function slaProgress(created: string, due: string | null): number | null {
  if (!due) return null;
  const start = new Date(created).getTime();
  const end = new Date(due).getTime();
  if (end <= start) return 1;
  return Math.min(Math.max((Date.now() - start) / (end - start), 0), 1);
}

export default function ApprovalCard({
  approval,
  index,
  busy,
  onDecide,
}: {
  approval: Approval;
  index: number;
  busy: boolean;
  onDecide: (approval: Approval, action: 'approve' | 'reject' | 'escalate') => void;
}) {
  const open = approval.status === 'Pending' || approval.status === 'Escalated';
  const sla = slaProgress(approval.createdAt, approval.slaDueAt);
  const breached = sla !== null && sla >= 1;

  return (
    <Card
      component={motion.div}
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.3) }}
      sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}
    >
      <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Stack direction="row" spacing={1} alignItems="flex-start">
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.35 }}>
              {approval.title}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {approval.requester} · {relativeTime(approval.createdAt)}
            </Typography>
          </Box>
          <Chip
            size="small"
            color={STATUS_COLOR[approval.status]}
            variant="outlined"
            label={approval.status}
          />
        </Stack>

        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {approval.description}
        </Typography>

        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          <Chip
            size="small"
            color={PRIORITY_COLOR[approval.priority]}
            label={approval.priority}
          />
          <Chip size="small" variant="outlined" label={approval.category} />
          <Tooltip title="Risk score assigned by the policy engine">
            <Chip size="small" variant="outlined" label={`Risk ${approval.riskScore}`} />
          </Tooltip>
          {approval.runId && (
            <Chip size="small" variant="outlined" color="primary" label="Workflow gate" />
          )}
        </Stack>

        {/* Decision context */}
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
              {Object.entries(approval.payload).slice(0, 4).map(([key, value]) => (
                <Stack key={key} direction="row" spacing={1} justifyContent="space-between">
                  <Typography variant="caption" sx={{ color: 'text.disabled' }} noWrap>
                    {key}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 650, maxWidth: '60%' }}
                    noWrap
                  >
                    {String(value)}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </Box>
        )}

        {open && sla !== null && (
          <Box>
            <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                SLA
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: breached ? 'error.main' : 'text.disabled', fontWeight: 650 }}
              >
                {breached ? 'Breached' : `${Math.round((1 - sla) * 100)}% remaining`}
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={sla * 100}
              color={breached ? 'error' : sla > 0.75 ? 'warning' : 'primary'}
            />
          </Box>
        )}

        {!open && approval.decidedBy && (
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {approval.status} by <strong>{approval.decidedBy}</strong>
            {approval.decisionNote ? ` — “${approval.decisionNote}”` : ''}
          </Typography>
        )}

        <Box sx={{ flex: 1 }} />

        {open && (
          <>
            <Divider />
            <Stack direction="row" spacing={1}>
              <Button
                fullWidth
                size="small"
                color="success"
                startIcon={<CheckIcon />}
                disabled={busy}
                onClick={() => onDecide(approval, 'approve')}
              >
                Approve
              </Button>
              <Button
                fullWidth
                size="small"
                color="error"
                variant="outlined"
                startIcon={<CloseIcon />}
                disabled={busy}
                onClick={() => onDecide(approval, 'reject')}
              >
                Reject
              </Button>
              {approval.status !== 'Escalated' && (
                <Tooltip title="Escalate">
                  <span>
                    <Button
                      size="small"
                      variant="outlined"
                      color="warning"
                      disabled={busy}
                      onClick={() => onDecide(approval, 'escalate')}
                      sx={{ minWidth: 40, px: 1 }}
                    >
                      <ArrowUpwardIcon fontSize="small" />
                    </Button>
                  </span>
                </Tooltip>
              )}
            </Stack>
          </>
        )}
      </CardContent>
    </Card>
  );
}
