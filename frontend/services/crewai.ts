'use client';

/**
 * CrewAI pillar API layer (Sprint 22) — dashboard, task templates, execution
 * history, logs, engine status and insights. Crew/agent/tool CRUD itself is
 * not duplicated here: `crewApi`/`agentApi`/`toolApi`/`llmApi` from
 * `@/services/runtimeApi` are reused directly by `useCrewAi`. Same
 * class-with-singleton shape as `services/dify.ts`/`services/n8n.ts`.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  CrewAiDashboard,
  CrewAiEngineStatus,
  CrewAiExecutionResponse,
  CrewAiInsights,
  CrewAiLogResponse,
  CrewAiTask,
  CrewAiTaskListResponse,
  CrewAiTaskPayload,
} from '@/types/crewai';

class CrewAiService {
  /* ============================================================ Dashboard */
  async dashboard(): Promise<CrewAiDashboard> {
    return get<CrewAiDashboard>('/crewai/dashboard');
  }

  async engineStatus(): Promise<CrewAiEngineStatus> {
    return get<CrewAiEngineStatus>('/crewai/engine/status');
  }

  async insights(): Promise<CrewAiInsights> {
    return get<CrewAiInsights>('/crewai/insights');
  }

  /* ================================================================ Tasks */
  async tasks(crewId: string): Promise<CrewAiTask[]> {
    return (await get<CrewAiTaskListResponse>(`/crewai/crews/${crewId}/tasks`)).tasks;
  }

  async createTask(crewId: string, payload: CrewAiTaskPayload): Promise<CrewAiTask> {
    return post<CrewAiTask>(`/crewai/crews/${crewId}/tasks`, payload);
  }

  async updateTask(taskId: string, payload: CrewAiTaskPayload): Promise<CrewAiTask> {
    return put<CrewAiTask>(`/crewai/tasks/${taskId}`, payload);
  }

  async deleteTask(taskId: string): Promise<void> {
    await remove(`/crewai/tasks/${taskId}`);
  }

  /* =========================================================== Executions */
  async executions(page = 1, pageSize = 50): Promise<CrewAiExecutionResponse> {
    return get<CrewAiExecutionResponse>('/crewai/executions', { page, pageSize });
  }

  /* =================================================================== Logs */
  async logs(beforeId?: string, limit = 100): Promise<CrewAiLogResponse> {
    return get<CrewAiLogResponse>(
      '/crewai/logs',
      beforeId ? { beforeId, limit } : { limit },
    );
  }
}

const crewAiService = new CrewAiService();

export default crewAiService;
