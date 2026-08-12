/**
 * Runtime Operations domain model — mirrors backend/app/schemas/runtime.py.
 *
 * An "execution" here is a `WorkflowRun` seen through an operator's lens:
 * progress, timing, and the diagnostics attached to it. The status values match
 * the executor's own, so nothing has to be translated between the two views.
 */

export type RuntimeStatus =
  | 'Queued'
  | 'Running'
  | 'Paused'
  | 'Waiting'
  | 'AwaitingApproval'
  | 'Completed'
  | 'Failed'
  | 'Cancelled';

export type Severity = 'Info' | 'Warning' | 'Error' | 'Critical';

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

/** States in which nothing further will happen to a run. */
export const TERMINAL_STATUSES: RuntimeStatus[] = ['Completed', 'Failed', 'Cancelled'];

export const isTerminal = (status: RuntimeStatus): boolean =>
  TERMINAL_STATUSES.includes(status);

/* ------------------------------------------------------------- Executions */

export interface RuntimeExecution {
  executionId: string;
  workflowId: string;
  workflowName: string;
  version: string;
  status: RuntimeStatus;
  startedAt: string;
  completedAt: string | null;
  durationMs: number;
  triggeredBy: string;
  triggerType: string;
  currentNodeId: string | null;
  /** Fraction of the graph walked, 0–1. */
  progress: number;
  stepCount: number;
  failedSteps: number;
  skippedSteps: number;
  /** Tool calls made across the run's steps. */
  toolInvocations: number;
  /** Summed from the run's steps; 0 when no LLM was invoked. */
  tokenUsage: number;
  /** USD at the configured rate — 0 on a local provider by design. */
  estimatedCost: number;
  engine: string;
  error: string | null;
  input: string;
}

export interface ExecutionListResponse {
  executions: RuntimeExecution[];
}

/* --------------------------------------------------------------- Timeline */

export interface TimelineStep {
  stepId: string;
  executionId: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  startedAt: string;
  completedAt: string | null;
  durationMs: number;
  status: RuntimeStatus;
  detail: string;
  retryCount: number;
}

export interface TimelineResponse {
  timeline: TimelineStep[];
}

/* ----------------------------------------------------------------- Events */

export interface RuntimeEvent {
  eventId: string;
  executionId: string | null;
  timestamp: string;
  type: string;
  source: string;
  severity: Severity;
  message: string;
  payload: Record<string, unknown>;
}

export interface EventResponse {
  events: RuntimeEvent[];
}

/* ------------------------------------------------------------------- Logs */

export interface RuntimeLog {
  logId: string;
  executionId: string;
  timestamp: string;
  level: LogLevel;
  component: string;
  message: string;
  details: Record<string, unknown>;
}

export interface LogResponse {
  logs: RuntimeLog[];
}

/* ------------------------------------------------------------------ Trace */

export interface TraceSpan {
  spanId: string;
  parentSpanId: string | null;
  executionId: string;
  operation: string;
  component: string;
  nodeId: string | null;
  startedAt: string;
  completedAt: string | null;
  durationMs: number;
  status: RuntimeStatus;
  metadata: Record<string, unknown>;
}

export interface TraceResponse {
  spans: TraceSpan[];
}

/* ---------------------------------------------------------------- Metrics */

/** Memory *service* utilisation — distinct from host RAM. */
export interface MemoryStoreUtilisation {
  total: number;
  embedded: number;
  unembedded: number;
  approxVectorBytes: number;
  /** Percentage of records actually indexed and therefore retrievable. */
  coverage: number;
  available: boolean;
}

export interface RuntimeMetrics {
  tokenUsage: number;
  estimatedCost: number;
  /** Configured USD per 1,000 tokens; 0 means the provider is not metered. */
  costPer1kTokens: number;
  toolInvocations: number;
  memoryStore: MemoryStoreUtilisation;
  runningExecutions: number;
  queuedExecutions: number;
  waitingExecutions: number;
  completedExecutions: number;
  failedExecutions: number;
  cancelledExecutions: number;
  totalExecutions: number;
  averageExecutionMs: number;
  successRate: number;
  workflowThroughput: number;
  agentThroughput: number;
  queueDepth: number;
  cpu: number;
  memory: number;
  pendingApprovals: number;
}

export interface MetricsResponse {
  metrics: RuntimeMetrics;
}

/* ----------------------------------------------------------------- Alerts */

export interface RuntimeAlert {
  alertId: string;
  severity: Severity;
  title: string;
  description: string;
  source: string;
  executionId: string | null;
  workflowId: string | null;
  acknowledged: boolean;
  acknowledgedBy: string | null;
  createdAt: string;
}

export interface AlertResponse {
  alerts: RuntimeAlert[];
}

/* -------------------------------------------------------------- Inspector */

export interface ExecutionInspection {
  execution: RuntimeExecution;
  timeline: TimelineStep[];
  logs: RuntimeLog[];
  trace: TraceSpan[];
  events: RuntimeEvent[];
}

/* -------------------------------------------------------------- Dashboard */

export interface RuntimeDashboard {
  metrics: RuntimeMetrics;
  activeExecutions: RuntimeExecution[];
  activeAlerts: RuntimeAlert[];
  recentEvents: RuntimeEvent[];
}

export interface RuntimeHealth {
  status: 'ok' | 'degraded' | 'critical';
  openExecutions: number;
  unacknowledgedAlerts: number;
  criticalAlerts: number;
  eventBufferSize: number;
  at: string;
}
