/**
 * Runtime domain model — mirrors backend/app/schemas/agent.py one-to-one.
 */

export type AgentStatus = 'Ready' | 'Running' | 'Disabled' | 'Failed';
export type ToolStatus = 'Loaded' | 'Disabled' | 'Failed';
export type ToolHealth = 'Healthy' | 'Degraded' | 'Down';
export type CrewStatus = 'Idle' | 'Running' | 'Paused' | 'Failed';
export type ExecutionOrder = 'sequential' | 'hierarchical' | 'parallel';
export type CrewEngine = 'native' | 'crewai';
export type AgentEngine = 'native' | 'langchain' | 'deepagents';

export interface EngineOption {
  value: CrewEngine;
  label: string;
  available: boolean;
  detail: string;
  supportsApprovalGates: boolean;
}

/* ------------------------------------------------------------------ Tools */

export interface ToolSummary {
  toolId: string;
  name: string;
  description: string;
  category: string;
  version: string;
  status: ToolStatus;
  health: ToolHealth;
  icon: string;
  docsUrl: string | null;
  invocations: number;
  avgLatencyMs: number;
}

export interface ToolExecuteResult {
  success: boolean;
  output: unknown;
  durationMs: number;
  error: string | null;
}

/* ----------------------------------------------------------------- Agents */

export interface Agent {
  agentId: string;
  name: string;
  description: string;
  role: string;
  llmProvider: string;
  llmModel: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
  status: AgentStatus;
  engine: AgentEngine;
  memoryEnabled: boolean;
  graphragEnabled: boolean;
  toolCount: number;
  executions: number;
  avgDurationMs: number;
  successRate: number;
  tools: ToolSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface AgentFormData {
  name: string;
  description: string;
  role: string;
  llmProvider: string;
  llmModel: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
  engine: AgentEngine;
  memoryEnabled: boolean;
  graphragEnabled: boolean;
  toolIds: string[];
}

export interface ToolCallTrace {
  tool: string;
  durationMs: number;
  status: 'ok' | 'error';
}

export interface AgentExecutionResult {
  runId: string;
  success: boolean;
  output: string;
  durationMs: number;
  toolCalls: number;
  tokensUsed: number;
  trace: ToolCallTrace[];
  error: string | null;
}

export interface AgentRun {
  runId: string;
  input: string;
  output: string;
  success: boolean;
  durationMs: number;
  toolCalls: number;
  tokensUsed: number;
  error: string | null;
  createdAt: string;
}

/* ------------------------------------------------------------------ Crews */

export interface CrewMember {
  agentId: string;
  name: string;
  role: string;
  status: AgentStatus;
  position: number;
}

export interface Crew {
  crewId: string;
  name: string;
  description: string;
  managerAgentId: string | null;
  managerName: string | null;
  executionOrder: ExecutionOrder;
  engine: CrewEngine;
  sharedMemory: boolean;
  workflowBinding: string | null;
  status: CrewStatus;
  executions: number;
  members: CrewMember[];
  createdAt: string;
  updatedAt: string;
}

export interface CrewFormData {
  name: string;
  description: string;
  managerAgentId: string | null;
  executionOrder: ExecutionOrder;
  engine: CrewEngine;
  sharedMemory: boolean;
  workflowBinding: string | null;
  members: { agentId: string; role: string }[];
}

export interface CrewStepResult {
  agentId: string;
  agentName: string;
  role: string;
  output: string;
  /** null when the engine could not measure this step. */
  durationMs: number | null;
  toolCalls: number;
  success: boolean;
}

export interface CrewExecutionResult {
  crewId: string;
  success: boolean;
  totalDurationMs: number;
  steps: CrewStepResult[];
  summary: string;
}

/* ------------------------------------------------------------- LLM options */

export const LLM_PROVIDERS = [
  {
    value: 'anthropic',
    label: 'Anthropic',
    models: [
      { value: 'claude-opus-5', label: 'Claude Opus 5' },
      { value: 'claude-sonnet-5', label: 'Claude Sonnet 5' },
      { value: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5' },
    ],
  },
  {
    value: 'openai',
    label: 'OpenAI',
    models: [
      { value: 'gpt-4o', label: 'GPT-4o' },
      { value: 'gpt-4o-mini', label: 'GPT-4o mini' },
    ],
  },
  {
    value: 'local',
    label: 'Self-hosted',
    models: [
      { value: 'llama-3.3-70b', label: 'Llama 3.3 70B' },
      { value: 'mistral-large', label: 'Mistral Large' },
    ],
  },
] as const;
