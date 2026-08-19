'use client';

import * as React from 'react';

import { observabilityApi } from '@/services/observability';
import type {
  AuditRecord,
  CostMetric,
  ExecutionStep,
  GuardrailViolation,
  ObservabilityAlert,
  ObservabilityDashboard,
  ReplayBundle,
  ReplaySession,
  SafetyEvent,
  SearchResult,
  Span,
  TokenMetric,
  Trace,
} from '@/types/observability';

export interface UseObservabilityResult {
  dashboard: ObservabilityDashboard | null;
  traces: Trace[];
  sessions: ReplaySession[];
  costs: CostMetric[];
  tokens: TokenMetric[];
  safetyEvents: SafetyEvent[];
  guardrailViolations: GuardrailViolation[];
  alerts: ObservabilityAlert[];
  auditRecords: AuditRecord[];

  /** Spans for the trace last passed to `loadTrace`. */
  spans: Span[];
  selectedTraceId: string | null;
  inspecting: boolean;

  /** Steps for the trace last passed to `loadTimeline`. */
  timeline: ExecutionStep[];
  loadingTimeline: boolean;

  /** Full replay bundle for the session last passed to `replaySession`. */
  activeReplay: ReplayBundle | null;
  replaying: boolean;

  loading: boolean;
  refreshing: boolean;
  error: string | null;

  refresh: () => Promise<void>;
  loadTrace: (traceId: string) => Promise<void>;
  loadTimeline: (traceId: string) => Promise<void>;
  replaySession: (sessionId: string) => Promise<ReplayBundle | undefined>;
  acknowledgeAlert: (alertId: string) => Promise<void>;
  search: (query: string) => Promise<SearchResult | undefined>;
}

const message = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

/**
 * Central state for the AI Observability & Reliability Center.
 *
 * One `refresh()` pulls the dashboard alongside every list panel, so the KPI
 * cards and the modules below them always describe the same moment — the
 * same reasoning `useRuntime` uses for the Runtime Operations Center.
 */
export function useObservability(): UseObservabilityResult {
  const [dashboard, setDashboard] = React.useState<ObservabilityDashboard | null>(null);
  const [traces, setTraces] = React.useState<Trace[]>([]);
  const [sessions, setSessions] = React.useState<ReplaySession[]>([]);
  const [costs, setCosts] = React.useState<CostMetric[]>([]);
  const [tokens, setTokens] = React.useState<TokenMetric[]>([]);
  const [safetyEvents, setSafetyEvents] = React.useState<SafetyEvent[]>([]);
  const [guardrailViolations, setGuardrailViolations] = React.useState<GuardrailViolation[]>([]);
  const [alerts, setAlerts] = React.useState<ObservabilityAlert[]>([]);
  const [auditRecords, setAuditRecords] = React.useState<AuditRecord[]>([]);

  const [spans, setSpans] = React.useState<Span[]>([]);
  const [selectedTraceId, setSelectedTraceId] = React.useState<string | null>(null);
  const [inspecting, setInspecting] = React.useState(false);

  const [timeline, setTimeline] = React.useState<ExecutionStep[]>([]);
  const [loadingTimeline, setLoadingTimeline] = React.useState(false);

  const [activeReplay, setActiveReplay] = React.useState<ReplayBundle | null>(null);
  const [replaying, setReplaying] = React.useState(false);

  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const refresh = React.useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [dash, tr, sess, cost, tok, safety, guardrails, alertList, audit] =
        await Promise.all([
          observabilityApi.dashboard(),
          observabilityApi.traces(),
          observabilityApi.sessions(),
          observabilityApi.costs(),
          observabilityApi.tokenMetrics(),
          observabilityApi.safetyEvents(),
          observabilityApi.guardrailViolations(),
          observabilityApi.alerts(),
          observabilityApi.auditRecords(),
        ]);
      setDashboard(dash);
      setTraces(tr);
      setSessions(sess);
      setCosts(cost);
      setTokens(tok);
      setSafetyEvents(safety);
      setGuardrailViolations(guardrails);
      setAlerts(alertList);
      setAuditRecords(audit);
    } catch (err) {
      setError(message(err, 'Unable to load observability data.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const loadTrace = React.useCallback(async (traceId: string) => {
    setInspecting(true);
    setSelectedTraceId(traceId);
    try {
      setSpans(await observabilityApi.spans(traceId));
    } catch (err) {
      setError(message(err, 'Could not load spans for this trace.'));
      setSpans([]);
    } finally {
      setInspecting(false);
    }
  }, []);

  const loadTimeline = React.useCallback(async (traceId: string) => {
    setLoadingTimeline(true);
    try {
      setTimeline(await observabilityApi.timeline(traceId));
    } catch (err) {
      setError(message(err, 'Could not load the execution timeline.'));
      setTimeline([]);
    } finally {
      setLoadingTimeline(false);
    }
  }, []);

  const replaySession = React.useCallback(async (sessionId: string) => {
    setReplaying(true);
    try {
      const bundle = await observabilityApi.replay(sessionId);
      setActiveReplay(bundle);
      return bundle;
    } catch (err) {
      setError(message(err, 'Could not replay this session.'));
      setActiveReplay(null);
      return undefined;
    } finally {
      setReplaying(false);
    }
  }, []);

  const acknowledgeAlert = React.useCallback(
    async (alertId: string) => {
      await observabilityApi.acknowledgeAlert(alertId);
      await refresh();
    },
    [refresh],
  );

  const search = React.useCallback(async (query: string) => {
    try {
      return await observabilityApi.search(query);
    } catch (err) {
      setError(message(err, 'Search failed.'));
      return undefined;
    }
  }, []);

  return {
    dashboard,
    traces,
    sessions,
    costs,
    tokens,
    safetyEvents,
    guardrailViolations,
    alerts,
    auditRecords,
    spans,
    selectedTraceId,
    inspecting,
    timeline,
    loadingTimeline,
    activeReplay,
    replaying,
    loading,
    refreshing,
    error,
    refresh,
    loadTrace,
    loadTimeline,
    replaySession,
    acknowledgeAlert,
    search,
  };
}
