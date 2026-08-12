'use client';

import * as React from 'react';

import { approvalApi, workflowApi } from '@/services/orchestrationApi';
import type {
  Approval,
  ApprovalCounts,
  ApprovalStatus,
  Workflow,
  WorkflowFormData,
  WorkflowRun,
  WorkflowRuntimeHealth,
  WorkflowStatistics,
} from '@/types/workflow';

/** Approval views the dashboard can request. */
export type ApprovalScope = ApprovalStatus | 'All' | 'Queue';

export interface UseWorkflowsOptions {
  /** Load the workflow list on mount. Default true. */
  workflows?: boolean;
  /** Load approvals on mount. Default true. */
  approvals?: boolean;
  /** Initial approval view. Default 'All'. */
  scope?: ApprovalScope;
}

export interface UseWorkflowsResult {
  workflows: Workflow[];
  filteredWorkflows: Workflow[];
  approvals: Approval[];
  counts: ApprovalCounts | null;
  runs: WorkflowRun[];

  loading: boolean;
  saving: boolean;
  error: string | null;

  search: string;
  setSearch: (value: string) => void;

  refresh: () => Promise<void>;
  /**
   * `'Queue'` reads the urgency-ordered review queue endpoint; any other value
   * filters the plain list.
   */
  refreshApprovals: (scope?: ApprovalScope, showSpinner?: boolean) => Promise<void>;
  refreshRuns: (workflowId?: string) => Promise<void>;

  approvalsLoading: boolean;
  approvalsError: string | null;

  createWorkflow: (data: Partial<WorkflowFormData>) => Promise<Workflow>;
  updateWorkflow: (workflowId: string, data: WorkflowFormData) => Promise<Workflow>;
  deleteWorkflow: (workflowId: string) => Promise<void>;

  executeWorkflow: (workflowId: string, input?: string, trigger?: string) => Promise<WorkflowRun>;

  pauseExecution: (runId: string, note?: string) => Promise<WorkflowRun>;
  resumeExecution: (runId: string) => Promise<WorkflowRun>;
  cancelExecution: (runId: string, note?: string) => Promise<WorkflowRun>;

  statistics: WorkflowStatistics | null;
  runtimeHealth: WorkflowRuntimeHealth | null;
  refreshStatistics: () => Promise<void>;

  approveTask: (approvalId: string, note?: string) => Promise<void>;
  rejectTask: (approvalId: string, note?: string) => Promise<void>;
  escalateTask: (approvalId: string, note?: string) => Promise<void>;
}

const message = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

/**
 * Centralised workflow + approval state.
 *
 * Pages that only need to read and act on workflows can consume this instead of
 * repeating load/error/CRUD plumbing. The Studio page keeps its own React Flow
 * canvas state — graph editing is inherently local — but shares this hook's
 * list, run and approval operations.
 */
export function useWorkflows(options: UseWorkflowsOptions = {}): UseWorkflowsResult {
  const { workflows: loadWorkflows = true, approvals: loadApprovals = true, scope = 'All' } =
    options;

  const [workflows, setWorkflows] = React.useState<Workflow[]>([]);
  const [approvals, setApprovals] = React.useState<Approval[]>([]);
  const [counts, setCounts] = React.useState<ApprovalCounts | null>(null);
  const [runs, setRuns] = React.useState<WorkflowRun[]>([]);

  const [loading, setLoading] = React.useState(loadWorkflows);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [approvalsLoading, setApprovalsLoading] = React.useState(loadApprovals);
  const [approvalsError, setApprovalsError] = React.useState<string | null>(null);
  const [statistics, setStatistics] = React.useState<WorkflowStatistics | null>(null);
  const [runtimeHealth, setRuntimeHealth] = React.useState<WorkflowRuntimeHealth | null>(
    null,
  );

  /* ------------------------------------------------------------- Workflows */

  const refresh = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setWorkflows(await workflowApi.list());
    } catch (err) {
      setError(message(err, 'Unable to load workflows.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshRuns = React.useCallback(async (workflowId?: string) => {
    try {
      setRuns(await workflowApi.runs(workflowId));
    } catch {
      // Run history is supplementary — a failure here must not blank the page.
    }
  }, []);

  /* ------------------------------------------------------------- Approvals */

  const scopeRef = React.useRef<ApprovalScope>(scope);

  const refreshApprovals = React.useCallback(
    async (scope: ApprovalScope = scopeRef.current, showSpinner = false) => {
      scopeRef.current = scope;
      if (showSpinner) setApprovalsLoading(true);
      setApprovalsError(null);
      try {
        const payload =
          scope === 'Queue' ? await approvalApi.queue() : await approvalApi.list(scope);
        setApprovals(payload.approvals);
        setCounts(payload.counts);
      } catch (err) {
        setApprovalsError(message(err, 'Failed to load approvals.'));
      } finally {
        setApprovalsLoading(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    if (loadWorkflows) void refresh();
    if (loadApprovals) void refreshApprovals(scope, true);
  }, [loadWorkflows, loadApprovals, scope, refresh, refreshApprovals]);

  /* ------------------------------------------------------------------ CRUD */

  const createWorkflow = React.useCallback(
    async (data: Partial<WorkflowFormData>) => {
      setSaving(true);
      try {
        const created = await workflowApi.create(data);
        await refresh();
        return created;
      } finally {
        setSaving(false);
      }
    },
    [refresh],
  );

  const updateWorkflow = React.useCallback(
    async (workflowId: string, data: WorkflowFormData) => {
      setSaving(true);
      try {
        const updated = await workflowApi.update(workflowId, data);
        await refresh();
        return updated;
      } finally {
        setSaving(false);
      }
    },
    [refresh],
  );

  const deleteWorkflow = React.useCallback(
    async (workflowId: string) => {
      setSaving(true);
      try {
        await workflowApi.remove(workflowId);
        await refresh();
      } finally {
        setSaving(false);
      }
    },
    [refresh],
  );

  /* --------------------------------------------------------------- Runtime */

  const executeWorkflow = React.useCallback(
    async (workflowId: string, input = '', trigger = 'manual') => {
      const run = await workflowApi.execute(workflowId, input, trigger);
      // A run can raise an approval gate and always changes the execution
      // counters, so both projections are refreshed off the back of it.
      await Promise.all([
        loadWorkflows ? refresh() : Promise.resolve(),
        loadApprovals ? refreshApprovals() : Promise.resolve(),
      ]);
      return run;
    },
    [loadWorkflows, loadApprovals, refresh, refreshApprovals],
  );

  /**
   * Pause, resume and cancel all return the updated run and refresh the
   * projections a state change can move (run counters, and any approval gate
   * withdrawn by a cancel).
   */
  const afterRunChange = React.useCallback(async () => {
    await Promise.all([
      loadWorkflows ? refresh() : Promise.resolve(),
      loadApprovals ? refreshApprovals() : Promise.resolve(),
    ]);
  }, [loadWorkflows, loadApprovals, refresh, refreshApprovals]);

  const pauseExecution = React.useCallback(
    async (runId: string, note = '') => {
      const run = await workflowApi.pause(runId, note);
      await afterRunChange();
      return run;
    },
    [afterRunChange],
  );

  const resumeExecution = React.useCallback(
    async (runId: string) => {
      const run = await workflowApi.resume(runId);
      await afterRunChange();
      return run;
    },
    [afterRunChange],
  );

  const cancelExecution = React.useCallback(
    async (runId: string, note = '') => {
      const run = await workflowApi.cancel(runId, note);
      await afterRunChange();
      return run;
    },
    [afterRunChange],
  );

  const refreshStatistics = React.useCallback(async () => {
    // Dashboard extras — never allowed to fail the page.
    const [stats, health] = await Promise.allSettled([
      workflowApi.statistics(),
      workflowApi.health(),
    ]);
    if (stats.status === 'fulfilled') setStatistics(stats.value);
    if (health.status === 'fulfilled') setRuntimeHealth(health.value);
  }, []);

  /* ------------------------------------------------------------- Decisions */

  const decide = React.useCallback(
    async (action: 'approve' | 'reject' | 'escalate', approvalId: string, note = '') => {
      const fn =
        action === 'approve'
          ? approvalApi.approve
          : action === 'reject'
            ? approvalApi.reject
            : approvalApi.escalate;
      await fn(approvalId, note);
      // Deciding a gate can resume or cancel a paused run, so workflows move too.
      await Promise.all([
        refreshApprovals(),
        loadWorkflows ? refresh() : Promise.resolve(),
      ]);
    },
    [loadWorkflows, refresh, refreshApprovals],
  );

  const approveTask = React.useCallback(
    (approvalId: string, note = '') => decide('approve', approvalId, note),
    [decide],
  );
  const rejectTask = React.useCallback(
    (approvalId: string, note = '') => decide('reject', approvalId, note),
    [decide],
  );
  const escalateTask = React.useCallback(
    (approvalId: string, note = '') => decide('escalate', approvalId, note),
    [decide],
  );

  /* ---------------------------------------------------------------- Search */

  const filteredWorkflows = React.useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return workflows;
    return workflows.filter(
      (w) =>
        w.name.toLowerCase().includes(keyword) ||
        w.description.toLowerCase().includes(keyword) ||
        w.status.toLowerCase().includes(keyword) ||
        w.trigger.toLowerCase().includes(keyword),
    );
  }, [workflows, search]);

  return {
    workflows,
    filteredWorkflows,
    approvals,
    counts,
    runs,
    loading,
    saving,
    error,
    search,
    setSearch,
    refresh,
    refreshApprovals,
    refreshRuns,
    approvalsLoading,
    approvalsError,
    createWorkflow,
    updateWorkflow,
    deleteWorkflow,
    executeWorkflow,
    pauseExecution,
    resumeExecution,
    cancelExecution,
    statistics,
    runtimeHealth,
    refreshStatistics,
    approveTask,
    rejectTask,
    escalateTask,
  };
}
