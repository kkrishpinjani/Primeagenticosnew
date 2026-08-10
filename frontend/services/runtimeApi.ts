'use client';

import { get, post, put, remove } from '@/services/api';
import type {
  Agent,
  AgentExecutionResult,
  AgentFormData,
  AgentRun,
  Crew,
  CrewExecutionResult,
  CrewFormData,
  EngineOption,
  ToolExecuteResult,
  ToolSummary,
} from '@/types/agent';

export const agentApi = {
  list: async () => (await get<{ agents: Agent[] }>('/agents')).agents,
  getById: (agentId: string) => get<Agent>(`/agents/${agentId}`),
  create: (data: AgentFormData) => post<Agent>('/agents', data),
  update: (agentId: string, data: AgentFormData) => put<Agent>(`/agents/${agentId}`, data),
  remove: (agentId: string) => remove<void>(`/agents/${agentId}`),

  clone: (agentId: string, name?: string) =>
    post<Agent>(`/agents/${agentId}/clone`, { name: name ?? null }),
  enable: (agentId: string) => post<Agent>(`/agents/${agentId}/enable`),
  disable: (agentId: string) => post<Agent>(`/agents/${agentId}/disable`),

  execute: (agentId: string, input: string) =>
    post<AgentExecutionResult>(`/agents/${agentId}/execute`, { input }),
  runs: (agentId: string) => get<AgentRun[]>(`/agents/${agentId}/runs`),

  attachTool: (agentId: string, toolId: string) =>
    post<Agent>(`/agents/${agentId}/tools`, { toolId }),
  detachTool: (agentId: string, toolId: string) =>
    remove<Agent>(`/agents/${agentId}/tools/${toolId}`),
};

export interface LlmModel {
  value: string;
  label: string;
  family: string;
  parameterSize: string;
}

export interface LlmHealth {
  provider: string;
  available: boolean;
  baseUrl: string;
  models: string[];
  defaultModel?: string;
  error?: string;
}

export const llmApi = {
  health: () => get<LlmHealth>('/llm/health'),
  models: () =>
    get<{ provider: string; defaultModel: string; models: LlmModel[] }>('/llm/models'),
  engines: () => get<{ engines: EngineOption[] }>('/llm/engines'),
  agentEngines: () => get<{ engines: EngineOption[] }>('/llm/agent-engines'),
  workflowEngines: () => get<{ engines: EngineOption[] }>('/llm/workflow-engines'),
  integrations: () =>
    get<{ integrations: { name: string; configured: boolean; detail: string }[] }>(
      '/llm/integrations',
    ),
};

export const toolApi = {
  list: async () => (await get<{ tools: ToolSummary[] }>('/tools')).tools,
  getById: (toolId: string) => get<ToolSummary>(`/tools/${toolId}`),
  execute: (toolId: string, input: Record<string, unknown> = {}) =>
    post<ToolExecuteResult>(`/tools/${toolId}/execute`, { input }),
  toggle: (toolId: string) => post<ToolSummary>(`/tools/${toolId}/toggle`),
};

export const crewApi = {
  list: async () => (await get<{ crews: Crew[] }>('/crew')).crews,
  getById: (crewId: string) => get<Crew>(`/crew/${crewId}`),
  create: (data: CrewFormData) => post<Crew>('/crew', data),
  update: (crewId: string, data: CrewFormData) => put<Crew>(`/crew/${crewId}`, data),
  remove: (crewId: string) => remove<void>(`/crew/${crewId}`),

  execute: (crewId: string, brief: string) =>
    post<CrewExecutionResult>(`/crew/${crewId}/execute`, { brief }),
  pause: (crewId: string) => post<Crew>(`/crew/${crewId}/pause`),
  stop: (crewId: string) => post<Crew>(`/crew/${crewId}/stop`),
};
