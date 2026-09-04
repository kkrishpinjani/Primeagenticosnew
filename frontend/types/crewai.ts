/**
 * CrewAI pillar domain model — mirrors backend/app/schemas/crewai.py and the
 * CrewTask* additions to backend/app/schemas/agent.py one-to-one.
 *
 * Crew/Agent/Tool CRUD types (`Crew`, `Agent`, `CrewMember`, `CrewFormData`,
 * `CrewExecutionResult`, `EngineOption`, `CrewEngine`) already live in
 * `types/agent.ts` and are reused here, not redeclared.
 */

export interface CrewAiTask {
  taskId: string;
  crewId: string;
  name: string;
  agentId: string | null;
  agentName: string | null;
  description: string;
  expectedOutput: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface CrewAiTaskPayload {
  name: string;
  agentId: string | null;
  description: string;
  expectedOutput: string;
  position: number;
}

export interface CrewAiTaskListResponse {
  tasks: CrewAiTask[];
}

export interface CrewAiEngineStatus {
  engine: string;
  available: boolean;
  version: string | null;
  interpreter: string | null;
  detail: string;
}

export interface CrewAiRecentRun {
  runId: string;
  crewId: string | null;
  crewName: string | null;
  agentId: string;
  agentName: string;
  success: boolean;
  durationMs: number;
  createdAt: string;
}

export interface CrewAiDashboard {
  totalCrews: number;
  totalAgents: number;
  totalTasks: number;
  totalExecutions: number;
  executionsToday: number;
  successRate: number;
  engine: CrewAiEngineStatus;
  recentRuns: CrewAiRecentRun[];
}

export interface CrewAiExecution {
  runId: string;
  crewId: string | null;
  crewName: string | null;
  agentId: string;
  agentName: string;
  input: string;
  output: string;
  success: boolean;
  durationMs: number;
  tokensUsed: number;
  error: string | null;
  createdAt: string;
}

export interface CrewAiExecutionResponse {
  executions: CrewAiExecution[];
  total: number;
}

export interface CrewAiLogEvent {
  id: string;
  channel: string;
  level: 'info' | 'success' | 'warning' | 'error';
  source: string;
  message: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface CrewAiLogResponse {
  events: CrewAiLogEvent[];
}

export interface CrewAiCrewInsight {
  crewId: string;
  crewName: string;
  runs: number;
  successRate: number;
  avgDurationMs: number;
}

export interface CrewAiAgentInsight {
  agentId: string;
  agentName: string;
  runs: number;
  successRate: number;
  avgDurationMs: number;
}

export interface CrewAiInsights {
  perCrew: CrewAiCrewInsight[];
  perAgent: CrewAiAgentInsight[];
}
