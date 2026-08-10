'use client';

import * as React from 'react';
import {
  Badge,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import RefreshIcon from '@mui/icons-material/Refresh';
import { AnimatePresence } from 'framer-motion';
import { useSnackbar } from 'notistack';

import ApprovalCard from '@/components/approvals/ApprovalCard';
import PageHeader from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import { approvalApi } from '@/services/orchestrationApi';
import type { Approval, ApprovalCounts, ApprovalStatus } from '@/types/workflow';

type Tabs = ApprovalStatus | 'Queue';

const TABS: { value: Tabs; label: string }[] = [
  { value: 'Pending', label: 'Pending' },
  { value: 'Queue', label: 'Review queue' },
  { value: 'Escalated', label: 'Escalated' },
  { value: 'Approved', label: 'Approved' },
  { value: 'Rejected', label: 'Rejected' },
];

type Action = 'approve' | 'reject' | 'escalate';

const ACTION_COPY: Record<Action, { title: string; verb: string; hint: string }> = {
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

function ApprovalsContent() {
  const { enqueueSnackbar } = useSnackbar();

  const [tab, setTab] = React.useState<Tabs>('Pending');
  const [approvals, setApprovals] = React.useState<Approval[]>([]);
  const [counts, setCounts] = React.useState<ApprovalCounts | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const [pending, setPending] = React.useState<{ approval: Approval; action: Action } | null>(
    null,
  );
  const [note, setNote] = React.useState('');

  const load = React.useCallback(
    async (which: Tabs, showSpinner = true) => {
      if (showSpinner) setLoading(true);
      setError(null);
      try {
        const payload =
          which === 'Queue' ? await approvalApi.queue() : await approvalApi.list(which);
        setApprovals(payload.approvals);
        setCounts(payload.counts);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load approvals');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    void load(tab);
  }, [tab, load]);

  const confirm = async () => {
    if (!pending) return;
    const { approval, action } = pending;
    setBusyId(approval.approvalId);
    try {
      const fn =
        action === 'approve'
          ? approvalApi.approve
          : action === 'reject'
            ? approvalApi.reject
            : approvalApi.escalate;
      await fn(approval.approvalId, note.trim());
      enqueueSnackbar(
        `${approval.title} ${action === 'escalate' ? 'escalated' : `${action}d`}`,
        { variant: action === 'reject' ? 'warning' : 'success' },
      );
      setPending(null);
      setNote('');
      await load(tab, false);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Action failed', {
        variant: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const countFor = (value: Tabs): number | undefined => {
    if (!counts) return undefined;
    if (value === 'Queue') return counts.Pending + counts.Escalated;
    return counts[value];
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Approvals"
        subtitle="Human-in-the-loop decisions gating your automated workflows"
        actions={
          <Button
            variant="outlined"
            startIcon={<RefreshIcon />}
            onClick={() => load(tab)}
            disabled={loading}
          >
            Refresh
          </Button>
        }
      />

      <Card>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v as Tabs)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{ px: 1 }}
        >
          {TABS.map((t) => {
            const count = countFor(t.value);
            return (
              <Tab
                key={t.value}
                value={t.value}
                label={
                  <Badge
                    badgeContent={count}
                    color={t.value === 'Pending' || t.value === 'Queue' ? 'warning' : 'default'}
                    sx={{ '& .MuiBadge-badge': { right: -14, top: 2 } }}
                    showZero={false}
                  >
                    <Box sx={{ pr: count ? 1.5 : 0 }}>{t.label}</Box>
                  </Badge>
                }
              />
            );
          })}
        </Tabs>
      </Card>

      {error ? (
        <Card>
          <CardContent>
            <ErrorState description={error} onRetry={() => load(tab)} />
          </CardContent>
        </Card>
      ) : loading ? (
        <Grid container spacing={2.5}>
          {Array.from({ length: 4 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, md: 6, xl: 4 }}>
              <Skeleton variant="rounded" height={300} />
            </Grid>
          ))}
        </Grid>
      ) : approvals.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AssignmentTurnedInIcon}
              title={
                tab === 'Pending' || tab === 'Queue'
                  ? 'Nothing waiting on you'
                  : `No ${tab.toLowerCase()} requests`
              }
              description={
                tab === 'Pending' || tab === 'Queue'
                  ? 'Every request has been actioned. New workflow gates will appear here automatically.'
                  : 'Requests will show up here once they reach this state.'
              }
            />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2.5}>
          <AnimatePresence mode="popLayout">
            {approvals.map((approval, i) => (
              <Grid key={approval.approvalId} size={{ xs: 12, md: 6, xl: 4 }}>
                <ApprovalCard
                  approval={approval}
                  index={i}
                  busy={busyId === approval.approvalId}
                  onDecide={(a, action) => {
                    setPending({ approval: a, action });
                    setNote('');
                  }}
                />
              </Grid>
            ))}
          </AnimatePresence>
        </Grid>
      )}

      <Dialog
        open={Boolean(pending)}
        onClose={busyId ? undefined : () => setPending(null)}
        maxWidth="sm"
        fullWidth
      >
        {pending && (
          <>
            <DialogTitle component="div">
              <Typography variant="h6">{ACTION_COPY[pending.action].title}</Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {pending.approval.title}
              </Typography>
            </DialogTitle>
            <Divider />
            <DialogContent>
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
                {ACTION_COPY[pending.action].hint}
              </Typography>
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
            </DialogContent>
            <Divider />
            <DialogActions sx={{ px: 3, py: 2 }}>
              <Button variant="text" onClick={() => setPending(null)} disabled={Boolean(busyId)}>
                Cancel
              </Button>
              <Button
                onClick={confirm}
                disabled={Boolean(busyId)}
                color={
                  pending.action === 'reject'
                    ? 'error'
                    : pending.action === 'escalate'
                      ? 'warning'
                      : 'success'
                }
              >
                {ACTION_COPY[pending.action].verb}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Stack>
  );
}

export default function ApprovalsPage() {
  return (
    <AppShell>
      <ApprovalsContent />
    </AppShell>
  );
}
