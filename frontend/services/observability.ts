'use client';

import { get, post } from '@/services/api';
import type {
  AlertResponse,
  AuditResponse,
  CostResponse,
  ExecutionStep,
  GuardrailResponse,
  ObservabilityAlert,
  ObservabilityDashboard,
  ReplayBundle,
  ReplayResponse,
  SafetyResponse,
  SearchResult,
  Span,
  SpanResponse,
  TimelineResponse,
  TokenMetric,
  TokenResponse,
  Trace,
  TraceResponse,
} from '@/types/observability';

/**
 * AI Observability & Reliability Center API.
 *
 * A "trace" endpoint accepts either a `WorkflowRun` id or a standalone
 * `AgentRun` id — the backend resolves whichever one matches, so this layer
 * stays a thin, uniform wrapper regardless of which kind of execution
 * produced the trace.
 */
export const observabilityApi = {
  dashboard: () => get<ObservabilityDashboard>('/observability/dashboard'),

  /* ------------------------------------------------------------- Traces */
  traces: async (search?: string, limit = 100) =>
    (
      await get<TraceResponse>('/observability/traces', {
        ...(search ? { q: search } : {}),
        limit,
      })
    ).traces,

  trace: (traceId: string) => get<Trace>(`/observability/traces/${traceId}`),

  spans: async (traceId: string): Promise<Span[]> =>
    (await get<SpanResponse>(`/observability/traces/${traceId}/spans`)).spans,

  timeline: async (traceId: string): Promise<ExecutionStep[]> =>
    (await get<TimelineResponse>(`/observability/traces/${traceId}/timeline`)).steps,

  exportTrace: (traceId: string) => get(`/observability/traces/${traceId}/export`),

  /* ------------------------------------------------------------ Sessions */
  sessions: async (limit = 50) =>
    (await get<ReplayResponse>('/observability/sessions', { limit })).sessions,

  replay: (sessionId: string) =>
    get<ReplayBundle>(`/observability/sessions/${sessionId}/replay`),

  /* --------------------------------------------------------- Cost & tokens */
  costs: async () => (await get<CostResponse>('/observability/costs')).costs,

  tokenMetrics: async (): Promise<TokenMetric[]> =>
    (await get<TokenResponse>('/observability/tokens')).tokens,

  /* -------------------------------------------------------------- Safety */
  safetyEvents: async () => (await get<SafetyResponse>('/observability/safety')).events,

  guardrailViolations: async () =>
    (await get<GuardrailResponse>('/observability/guardrails')).violations,

  /* -------------------------------------------------------------- Alerts */
  alerts: async () => (await get<AlertResponse>('/observability/alerts')).alerts,

  acknowledgeAlert: (alertId: string) =>
    post<ObservabilityAlert>(`/observability/alerts/${alertId}/acknowledge`, {}),

  /* --------------------------------------------------------------- Audit */
  auditRecords: async (limit = 200) =>
    (await get<AuditResponse>('/observability/audit', { limit })).records,

  /* -------------------------------------------------------------- Search */
  search: (query: string) => get<SearchResult>('/observability/search', { q: query }),
};
