'use client';

import { get, post, put } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import type {
  ExecutionInspection,
  RuntimeAlert,
  RuntimeDashboard,
  RuntimeEvent,
  RuntimeExecution,
  RuntimeHealth,
  RuntimeMetrics,
  RuntimeLog,
  TimelineStep,
  TraceSpan,
} from '@/types/runtime';

/**
 * Runtime Operations Center API.
 *
 * Named `runtimeOpsApi` to keep it distinct from `runtimeApi` in
 * services/runtimeApi.ts, which covers agents/crews/tools — a different
 * meaning of "runtime" that predates this sprint.
 */
export const runtimeOpsApi = {
  /* ------------------------------------------------------------ Dashboard */
  dashboard: () => get<RuntimeDashboard>('/runtime/dashboard'),
  metrics: async () =>
    (await get<{ metrics: RuntimeMetrics }>('/runtime/metrics')).metrics,
  health: () => get<RuntimeHealth>('/runtime/health'),
  statistics: () => get<Record<string, number>>('/runtime/statistics'),

  /* ----------------------------------------------------------- Executions */
  executions: async (status?: string, limit = 50) =>
    (
      await get<{ executions: RuntimeExecution[] }>('/runtime/executions', {
        ...(status && status !== 'All' ? { status } : {}),
        limit,
      })
    ).executions,

  inspect: (executionId: string) =>
    get<ExecutionInspection>(`/runtime/executions/${executionId}`),

  timeline: async (executionId: string) =>
    (await get<{ timeline: TimelineStep[] }>(`/runtime/executions/${executionId}/timeline`))
      .timeline,

  logs: async (executionId: string) =>
    (await get<{ logs: RuntimeLog[] }>(`/runtime/executions/${executionId}/logs`)).logs,

  trace: async (executionId: string) =>
    (await get<{ spans: TraceSpan[] }>(`/runtime/executions/${executionId}/trace`)).spans,

  executionEvents: async (executionId: string) =>
    (await get<{ events: RuntimeEvent[] }>(`/runtime/executions/${executionId}/events`))
      .events,

  cancel: (executionId: string) =>
    post<RuntimeExecution>(`/runtime/executions/${executionId}/cancel`),
  retry: (executionId: string) =>
    post<RuntimeExecution>(`/runtime/executions/${executionId}/retry`),

  /* --------------------------------------------------------------- Events */
  events: async (limit = 100) =>
    (await get<{ events: RuntimeEvent[] }>('/runtime/events', { limit })).events,

  /* --------------------------------------------------------------- Alerts */
  alerts: async (includeAcknowledged = false) =>
    (
      await get<{ alerts: RuntimeAlert[] }>('/runtime/alerts', {
        includeAcknowledged,
      })
    ).alerts,

  acknowledge: (alertId: string) =>
    put<RuntimeAlert>(`/runtime/alerts/${alertId}/acknowledge`, {}),

  evaluateAlerts: async () =>
    (await post<{ alerts: RuntimeAlert[] }>('/runtime/alerts/evaluate', {})).alerts,

  /* ------------------------------------------------------------ Streaming */
  /**
   * Server-Sent Events feed of runtime events.
   *
   * EventSource cannot set headers, so the access token goes in the query
   * string — the server validates it before opening the stream, exactly as the
   * monitoring WebSocket does.
   *
   * The Runtime page uses the shared WebSocket by default (one connection for
   * the whole app). This is here for clients that prefer SSE, and returns null
   * when there is no session to authenticate with.
   */
  createEventStream(): EventSource | null {
    const token = useAuthStore.getState().accessToken;
    if (!token) return null;

    const base =
      process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8000/api/v1';
    return new EventSource(
      `${base}/runtime/events/stream?token=${encodeURIComponent(token)}`,
    );
  },
};
