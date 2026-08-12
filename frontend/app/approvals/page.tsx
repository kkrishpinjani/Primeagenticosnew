'use client';

import * as React from 'react';
import {
  Badge,
  Box,
  Button,
  Card,
  CardContent,
  Grid,
  InputAdornment,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
} from '@mui/material';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import { AnimatePresence } from 'framer-motion';
import { useSnackbar } from 'notistack';

import ApprovalCard from '@/components/approvals/ApprovalCard';
import ApprovalDialog, { type ApprovalAction } from '@/components/approvals/ApprovalDialog';
import PageHeader from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import { useWorkflows, type ApprovalScope } from '@/hooks/useWorkflows';
import type { Approval } from '@/types/workflow';

const TABS: { value: ApprovalScope; label: string }[] = [
  { value: 'Pending', label: 'Pending' },
  { value: 'Queue', label: 'Review queue' },
  { value: 'Escalated', label: 'Escalated' },
  { value: 'Approved', label: 'Approved' },
  { value: 'Rejected', label: 'Rejected' },
];

function ApprovalsContent() {
  const { enqueueSnackbar } = useSnackbar();

  // Approvals only — this page never renders the workflow list, so skip that fetch.
  const {
    approvals,
    counts,
    approvalsLoading: loading,
    approvalsError: error,
    refreshApprovals,
    approveTask,
    rejectTask,
    escalateTask,
  } = useWorkflows({ workflows: false, scope: 'Pending' });

  const [tab, setTab] = React.useState<ApprovalScope>('Pending');
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [pending, setPending] = React.useState<{
    approval: Approval;
    action: ApprovalAction;
  } | null>(null);

  // The mount fetch is owned by the hook; this covers later tab changes only.
  const firstRender = React.useRef(true);
  React.useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    void refreshApprovals(tab, true);
  }, [tab, refreshApprovals]);

  const decide = async (approvalId: string, action: ApprovalAction, note: string) => {
    const title = pending?.approval.title ?? 'Request';
    setBusyId(approvalId);
    try {
      const act =
        action === 'approve' ? approveTask : action === 'reject' ? rejectTask : escalateTask;
      await act(approvalId, note);
      enqueueSnackbar(`${title} ${action === 'escalate' ? 'escalated' : `${action}d`}`, {
        variant: action === 'reject' ? 'warning' : 'success',
      });
      setPending(null);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Action failed', {
        variant: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const filteredApprovals = React.useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return approvals;
    return approvals.filter(
      (a) =>
        a.title.toLowerCase().includes(keyword) ||
        a.description.toLowerCase().includes(keyword) ||
        a.requester.toLowerCase().includes(keyword) ||
        a.category.toLowerCase().includes(keyword),
    );
  }, [approvals, search]);

  const countFor = (value: ApprovalScope): number | undefined => {
    if (!counts) return undefined;
    if (value === 'Queue') return counts.Pending + counts.Escalated;
    if (value === 'All') return counts.All;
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
            onClick={() => refreshApprovals(tab, true)}
            disabled={loading}
          >
            Refresh
          </Button>
        }
      />

      <Card>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v as ApprovalScope)}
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

      <TextField
        fullWidth
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by title, requester, category…"
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ fontSize: 19, color: 'text.disabled' }} />
              </InputAdornment>
            ),
          },
        }}
      />

      {error ? (
        <Card>
          <CardContent>
            <ErrorState description={error} onRetry={() => refreshApprovals(tab, true)} />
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
      ) : filteredApprovals.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AssignmentTurnedInIcon}
              title={
                search.trim()
                  ? 'No matching requests'
                  : tab === 'Pending' || tab === 'Queue'
                    ? 'Nothing waiting on you'
                    : `No ${tab.toLowerCase()} requests`
              }
              description={
                search.trim()
                  ? 'No request in this tab matches your search. Try different wording.'
                  : tab === 'Pending' || tab === 'Queue'
                    ? 'Every request has been actioned. New workflow gates will appear here automatically.'
                    : 'Requests will show up here once they reach this state.'
              }
              action={
                search.trim() ? { label: 'Clear search', onClick: () => setSearch('') } : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2.5}>
          <AnimatePresence mode="popLayout">
            {filteredApprovals.map((approval, i) => (
              <Grid key={approval.approvalId} size={{ xs: 12, md: 6, xl: 4 }}>
                <ApprovalCard
                  approval={approval}
                  index={i}
                  busy={busyId === approval.approvalId}
                  onDecide={(a, action) => setPending({ approval: a, action })}
                />
              </Grid>
            ))}
          </AnimatePresence>
        </Grid>
      )}

      <ApprovalDialog
        open={Boolean(pending)}
        approval={pending?.approval ?? null}
        action={pending?.action}
        loading={Boolean(busyId)}
        onClose={() => setPending(null)}
        onDecide={decide}
      />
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
