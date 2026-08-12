'use client';

import * as React from 'react';

import { runtimeOpsApi } from '@/services/runtimeOpsApi';
import type {
  ExecutionInspection,
  RuntimeAlert,
  RuntimeDashboard,
  RuntimeEvent,
  RuntimeExecution,
  RuntimeHealth,
  RuntimeMetrics,
  RuntimeStatus,
} from '@/types/runtime';

export interface UseRuntimeResult {
  dashboard: RuntimeDashboard | null;
  metrics: RuntimeMetrics | null;
  health: RuntimeHealth | null;
  executions: RuntimeExecution[];
  filteredExecutions: RuntimeExecution[];
  events: RuntimeEvent[];
  alerts: RuntimeAlert[];

  selected: ExecutionInspection | null;
  selectedId: string | null;
  inspecting: boolean;

  loading: boolean;
  refreshing: boolean;
  error: string | null;

  search: string;
  setSearch: (value: string) => void;
  statusFilter: RuntimeStatus | 'All';
  setStatusFilter: (value: RuntimeStatus | 'All') => void;

  /** Poll the dashboard on an interval. Off by default. */
  autoRefresh: boolean;
  setAutoRefresh: (value: boolean) => void;

  /** Include already-acknowledged alerts in the alert list. */
  showAcknowledged: boolean;
  setShowAcknowledged: (value: boolean) => void;

  refresh: () => Promise<void>;
  loadExecution: (executionId: string) => Promise<void>;
  clearSelection: () => void;
  cancelExecution: (executionId: string) => Promise<void>;
  retryExecution: (executionId: string) => Promise<void>;
  acknowledgeAlert: (alertId: string) => Promise<void>;
}

const REFRESH_MS = 5000;

const message = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

/**
 * Central state for the Runtime Operations Center.
 *
 * One `refresh()` pulls dashboard, executions, events and alerts together, so
 * the panels on screen always describe the same moment rather than drifting
 * apart as independent fetches land.
 */
export function useRuntime(): UseRuntimeResult {
  const [dashboard, setDashboard] = React.useState<RuntimeDashboard | null>(null);
  const [health, setHealth] = React.useState<RuntimeHealth | null>(null);
  const [executions, setExecutions] = React.useState<RuntimeExecution[]>([]);
  const [events, setEvents] = React.useState<RuntimeEvent[]>([]);
  const [alerts, setAlerts] = React.useState<RuntimeAlert[]>([]);

  const [selected, setSelected] = React.useState<ExecutionInspection | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [inspecting, setInspecting] = React.useState(false);

  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<RuntimeStatus | 'All'>('All');
  const [autoRefresh, setAutoRefresh] = React.useState(false);
  const [showAcknowledged, setShowAcknowledged] = React.useState(false);

  const refresh = React.useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [dash, runs, feed, open, hp] = await Promise.all([
        runtimeOpsApi.dashboard(),
        runtimeOpsApi.executions(),
        runtimeOpsApi.events(120),
        runtimeOpsApi.alerts(showAcknowledged),
        runtimeOpsApi.health(),
      ]);
      setDashboard(dash);
      setExecutions(runs);
      setEvents(feed);
      setAlerts(open);
      setHealth(hp);
    } catch (err) {
      setError(message(err, 'Unable to load runtime information.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showAcknowledged]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  // Polling is opt-in: the dashboard aggregates several queries, so running it
  // every few seconds unattended is real load for little gain.
  React.useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(id);
  }, [autoRefresh, refresh]);

  const loadExecution = React.useCallback(async (executionId: string) => {
    setInspecting(true);
    setSelectedId(executionId);
    try {
      setSelected(await runtimeOpsApi.inspect(executionId));
    } catch (err) {
      setError(message(err, 'Could not load execution details.'));
      setSelected(null);
    } finally {
      setInspecting(false);
    }
  }, []);

  const clearSelection = React.useCallback(() => {
    setSelected(null);
    setSelectedId(null);
  }, []);

  /** After a control action, refresh the list and any open inspection. */
  const afterAction = React.useCallback(
    async (executionId?: string) => {
      await refresh();
      if (executionId && selectedId === executionId) {
        await loadExecution(executionId);
      }
    },
    [refresh, selectedId, loadExecution],
  );

  const cancelExecution = React.useCallback(
    async (executionId: string) => {
      await runtimeOpsApi.cancel(executionId);
      await afterAction(executionId);
    },
    [afterAction],
  );

  const retryExecution = React.useCallback(
    async (executionId: string) => {
      await runtimeOpsApi.retry(executionId);
      // A retry creates a *new* run, so the list matters more than the old one.
      await refresh();
    },
    [refresh],
  );

  const acknowledgeAlert = React.useCallback(
    async (alertId: string) => {
      await runtimeOpsApi.acknowledge(alertId);
      await refresh();
    },
    [refresh],
  );

  const filteredExecutions = React.useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return executions.filter((e) => {
      if (statusFilter !== 'All' && e.status !== statusFilter) return false;
      if (!keyword) return true;
      return (
        e.workflowName.toLowerCase().includes(keyword) ||
        e.executionId.toLowerCase().includes(keyword) ||
        e.status.toLowerCase().includes(keyword) ||
        e.triggeredBy.toLowerCase().includes(keyword)
      );
    });
  }, [executions, search, statusFilter]);

  return {
    dashboard,
    metrics: dashboard?.metrics ?? null,
    health,
    executions,
    filteredExecutions,
    events,
    alerts,
    selected,
    selectedId,
    inspecting,
    loading,
    refreshing,
    error,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    autoRefresh,
    setAutoRefresh,
    showAcknowledged,
    setShowAcknowledged,
    refresh,
    loadExecution,
    clearSelection,
    cancelExecution,
    retryExecution,
    acknowledgeAlert,
  };
}
