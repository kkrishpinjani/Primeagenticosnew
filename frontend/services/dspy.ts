'use client';

/**
 * DSPy pillar API layer (Sprint 23) — full CRUD for programs/signatures/
 * datasets plus real execute/evaluate/optimize calls against the
 * `.venv-dspy` sidecar, dashboard, insights, engine status and logs. Same
 * class-with-singleton shape as `services/crewai.ts`/`services/dify.ts`.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  DspyDashboard,
  DspyDataset,
  DspyDatasetPayload,
  DspyEngineStatus,
  DspyEvaluationRun,
  DspyExecution,
  DspyExecutionListResponse,
  DspyInsights,
  DspyLogResponse,
  DspyMetricName,
  DspyOptimizationRun,
  DspyOptimizerName,
  DspyProgram,
  DspyProgramPayload,
} from '@/types/dspy';

class DspyService {
  /* ============================================================ Dashboard */
  async dashboard(): Promise<DspyDashboard> {
    return get<DspyDashboard>('/dspy/dashboard');
  }

  async engineStatus(): Promise<DspyEngineStatus> {
    return get<DspyEngineStatus>('/dspy/engine/status');
  }

  async insights(): Promise<DspyInsights> {
    return get<DspyInsights>('/dspy/insights');
  }

  /* ============================================================= Programs */
  async programs(): Promise<DspyProgram[]> {
    return (await get<{ programs: DspyProgram[] }>('/dspy/programs')).programs;
  }

  async program(programId: string): Promise<DspyProgram> {
    return get<DspyProgram>(`/dspy/programs/${programId}`);
  }

  async createProgram(payload: DspyProgramPayload): Promise<DspyProgram> {
    return post<DspyProgram>('/dspy/programs', payload);
  }

  async updateProgram(programId: string, payload: DspyProgramPayload): Promise<DspyProgram> {
    return put<DspyProgram>(`/dspy/programs/${programId}`, payload);
  }

  async deleteProgram(programId: string): Promise<void> {
    await remove(`/dspy/programs/${programId}`);
  }

  /* ============================================================ Execution */
  async execute(programId: string, inputs: Record<string, unknown>): Promise<DspyExecution> {
    return post<DspyExecution>(`/dspy/programs/${programId}/execute`, { inputs });
  }

  async programExecutions(programId: string): Promise<DspyExecution[]> {
    return (await get<DspyExecutionListResponse>(`/dspy/programs/${programId}/executions`)).executions;
  }

  async executions(page = 1, pageSize = 50): Promise<DspyExecutionListResponse> {
    return get<DspyExecutionListResponse>('/dspy/executions', { page, pageSize });
  }

  /* ============================================================ Evaluation */
  async evaluate(programId: string, datasetId: string, metric: DspyMetricName): Promise<DspyEvaluationRun> {
    return post<DspyEvaluationRun>(`/dspy/programs/${programId}/evaluate`, { datasetId, metric });
  }

  async evaluations(programId: string): Promise<DspyEvaluationRun[]> {
    return (await get<{ runs: DspyEvaluationRun[] }>(`/dspy/programs/${programId}/evaluations`)).runs;
  }

  /* =========================================================== Optimization */
  async optimize(
    programId: string,
    datasetId: string,
    optimizer: DspyOptimizerName,
    metric: DspyMetricName,
    maxDemos = 4,
  ): Promise<DspyOptimizationRun> {
    return post<DspyOptimizationRun>(`/dspy/programs/${programId}/optimize`, { datasetId, optimizer, metric, maxDemos });
  }

  async optimizations(programId: string): Promise<DspyOptimizationRun[]> {
    return (await get<{ runs: DspyOptimizationRun[] }>(`/dspy/programs/${programId}/optimizations`)).runs;
  }

  /* =============================================================== Datasets */
  async datasets(): Promise<DspyDataset[]> {
    return (await get<{ datasets: DspyDataset[] }>('/dspy/datasets')).datasets;
  }

  async createDataset(payload: DspyDatasetPayload): Promise<DspyDataset> {
    return post<DspyDataset>('/dspy/datasets', payload);
  }

  async updateDataset(datasetId: string, payload: DspyDatasetPayload): Promise<DspyDataset> {
    return put<DspyDataset>(`/dspy/datasets/${datasetId}`, payload);
  }

  async deleteDataset(datasetId: string): Promise<void> {
    await remove(`/dspy/datasets/${datasetId}`);
  }

  /* =================================================================== Logs */
  async logs(beforeId?: string, limit = 100): Promise<DspyLogResponse> {
    return get<DspyLogResponse>('/dspy/logs', beforeId ? { beforeId, limit } : { limit });
  }
}

const dspyService = new DspyService();

export default dspyService;
