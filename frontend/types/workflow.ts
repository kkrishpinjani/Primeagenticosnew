/**
 * Orchestration domain model — mirrors backend/app/schemas/workflow.py.
 */

export type WorkflowStatus = 'Draft' | 'Published' | 'Archived';
export type WorkflowEngine = 'native' | 'langgraph';
export type RunStatus =
  | 'Running'
  | 'Paused'
  | 'AwaitingApproval'
  | 'Completed'
  | 'Failed'
  | 'Cancelled';
export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected' | 'Escalated';
export type Priority = 'Low' | 'Medium' | 'High' | 'Critical';

export type NodeKind =
  | 'trigger'
  | 'agent'
  | 'crew'
  | 'approval'
  | 'tool'
  | 'n8n'
  | 'dify'
  | 'notification'
  | 'end';

export interface AgenticNodeData {
  kind: NodeKind;
  label: string;
  /** Public id of the bound agent/crew/tool, or a free-text target. */
  ref?: string | null;
  description?: string;
  [key: string]: unknown;
}

export interface GraphNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: AgenticNodeData;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label?: string | null;
  animated?: boolean;
}

export interface Workflow {
  workflowId: string;
  name: string;
  description: string;
  trigger: string;
  status: WorkflowStatus;
  engine: WorkflowEngine;
  isEnabled: boolean;
  nodes: GraphNode[];
  edges: GraphEdge[];
  executions: number;
  successRate: number;
  avgDurationMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowFormData {
  name: string;
  description: string;
  trigger: string;
  status: WorkflowStatus;
  engine: WorkflowEngine;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface RunStep {
  nodeId: string;
  label: string;
  kind: string;
  status: 'ok' | 'error' | 'waiting' | 'skipped';
  durationMs: number;
  detail: string;
}

export interface WorkflowRun {
  runId: string;
  workflowId: string;
  workflowName: string;
  status: RunStatus;
  trigger: string;
  input: string;
  steps: RunStep[];
  currentNode: string | null;
  durationMs: number;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface Approval {
  approvalId: string;
  title: string;
  description: string;
  requester: string;
  category: string;
  status: ApprovalStatus;
  priority: Priority;
  riskScore: number;
  payload: Record<string, string>;
  runId: string | null;
  nodeId: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  slaDueAt: string | null;
  createdAt: string;
}

export interface WorkflowStatistics {
  workflows: number;
  published: number;
  drafts: number;
  totalRuns: number;
  running: number;
  paused: number;
  awaitingApproval: number;
  completed: number;
  failed: number;
  cancelled: number;
  pendingApprovals: number;
  successRate: number;
  avgDurationMs: number;
}

export interface WorkflowRuntimeHealth {
  status: string;
  engines: Record<string, { available: boolean; error?: string }>;
  openRuns: number;
  maxNodeVisits: number;
  at: string;
}

export interface ApprovalCounts {
  All: number;
  Pending: number;
  Approved: number;
  Rejected: number;
  Escalated: number;
}

/* ---------------------------------------------------------------- Monitoring */

export interface SystemMetrics {
  cpu: number;
  memory: number;
  runningAgents: number;
  runningCrews: number;
  runningWorkflows: number;
  awaitingApproval: number;
  pendingApprovals: number;
  queueDepth: number;
  runsLastHour: number;
  failuresLastHour: number;
  at: string;
}

export interface PlatformEvent {
  seq: number;
  channel: string;
  level: 'info' | 'success' | 'warning' | 'error';
  source: string;
  message: string;
  meta: Record<string, unknown>;
  at: string;
}

export interface MonitoringSnapshot {
  metrics: SystemMetrics;
  events: PlatformEvent[];
  history: { at: string; cpu: number; memory: number }[];
}
