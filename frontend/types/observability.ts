/**
 * AI Observability & Reliability Center domain model — mirrors
 * backend/app/schemas/observability.py.
 *
 * A "trace" here is a real `WorkflowRun` or a standalone `AgentRun` (one not
 * spawned by a workflow or crew) seen through an AI-operator's lens. Spans,
 * cost and token figures are all derived from the same execution rows the
 * Runtime Operations Center (Sprint 5) already records — nothing is a second,
 * independently-maintained copy of that history.
 */

import type { Severity } from '@/types/runtime';

export type TraceStatus = 'Running' | 'Completed' | 'Failed' | 'Cancelled';

export type SpanType =
  | 'Prompt'
  | 'LLM'
  | 'Tool'
  | 'Agent'
  | 'RAG'
  | 'Memory'
  | 'Embedding'
  | 'VectorSearch'
  | 'MCP'
  | 'Workflow'
  | 'System';

export type SafetySeverity = 'Low' | 'Medium' | 'High' | 'Critical';

/* ------------------------------------------------------------------ Trace */

export interface Trace {
  traceId: string;
  sessionId: string;
  requestId: string;
  application: string;
  userId: string | null;
  status: TraceStatus;
  startTime: string | null;
  endTime: string | null;
  durationMs: number;
  totalTokens: number;
  totalCost: number;
}

export interface TraceResponse {
  traces: Trace[];
}

/* ------------------------------------------------------------------- Span */

export interface Span {
  spanId: string;
  traceId: string;
  parentSpanId: string | null;
  name: string;
  type: SpanType;
  status: TraceStatus;
  startTime: string | null;
  endTime: string | null;
  durationMs: number;
  model: string | null;
  provider: string | null;
}

export interface SpanResponse {
  spans: Span[];
}

/* ------------------------------------------------------- Execution timeline */

export interface ExecutionStep {
  stepId: string;
  traceId: string;
  sequence: number;
  title: string;
  description: string;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number;
}

export interface TimelineResponse {
  steps: ExecutionStep[];
}

/* --------------------------------------------------------------- Replay */

export interface ReplaySession {
  sessionId: string;
  title: string;
  startedAt: string | null;
  endedAt: string | null;
  userId: string | null;
  totalRequests: number;
}

export interface ReplayResponse {
  sessions: ReplaySession[];
}

export interface ReplayBundle {
  trace: Trace;
  spans: Span[];
  timeline: ExecutionStep[];
  logs: {
    logId: string;
    executionId: string;
    timestamp: string;
    level: string;
    component: string;
    message: string;
    details: Record<string, unknown>;
  }[];
  auditTrail: AuditRecord[];
}

/* ---------------------------------------------------------- Cost & tokens */

export interface CostMetric {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  totalCost: number;
  currency: string;
}

export interface CostResponse {
  costs: CostMetric[];
}

export interface TokenMetric {
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface TokenResponse {
  tokens: TokenMetric[];
}

/* -------------------------------------------------------------- Safety */

export interface SafetyEvent {
  eventId: string;
  traceId: string | null;
  category: string;
  severity: SafetySeverity;
  message: string;
  detectedAt: string;
}

export interface SafetyResponse {
  events: SafetyEvent[];
}

export interface GuardrailViolation {
  violationId: string;
  traceId: string | null;
  rule: string;
  severity: SafetySeverity;
  actionTaken: string;
  resolved: boolean;
}

export interface GuardrailResponse {
  violations: GuardrailViolation[];
}

/* -------------------------------------------------------------- Alerts */

export interface ObservabilityAlert {
  alertId: string;
  title: string;
  severity: Severity;
  source: string;
  triggeredAt: string;
  acknowledged: boolean;
}

export interface AlertResponse {
  alerts: ObservabilityAlert[];
}

/* --------------------------------------------------------------- Audit */

export interface AuditRecord {
  auditId: string;
  traceId: string | null;
  actor: string;
  action: string;
  timestamp: string;
  metadata: Record<string, unknown>;
}

export interface AuditResponse {
  records: AuditRecord[];
}

/* ----------------------------------------------------------- Search */

export interface SearchResult {
  traces: Trace[];
  sessions: ReplaySession[];
}

/* ----------------------------------------------------------- Dashboard */

export interface ObservabilityDashboard {
  activeTraces: number;
  averageLatencyMs: number;
  successRate: number;
  totalTokensToday: number;
  totalCostToday: number;
  safetyEventsToday: number;
  activeAlerts: number;
}
