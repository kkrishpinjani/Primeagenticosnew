'use client';

import { get, post, put, remove } from '@/services/api';
import type {
  BenchmarkResponse,
  BenchmarkResultResponse,
  DatasetResponse,
  EvaluationDashboard,
  EvaluationDataset,
  EvaluationReport,
  EvaluationRun,
  EvaluationRunResponse,
  EvaluationSearchResult,
  ExperimentResponse,
  LeaderboardResponse,
  QualityScorecard,
  ReportResponse,
  ScorecardResponse,
} from '@/types/evaluation';

/**
 * AI Evaluation & Benchmarking Center API — talks to `/eval-center/*` (see
 * `types/evaluation.ts` for why this stays off the `/evaluation/*` prefix).
 */
export const evaluationApi = {
  dashboard: () => get<EvaluationDashboard>('/eval-center/dashboard'),

  /* ------------------------------------------------------------ Datasets */
  datasets: async () => (await get<DatasetResponse>('/eval-center/datasets')).datasets,

  dataset: (datasetId: string) => get<EvaluationDataset>(`/eval-center/datasets/${datasetId}`),

  createDataset: (dataset: Partial<EvaluationDataset>) =>
    post<EvaluationDataset>('/eval-center/datasets', dataset),

  updateDataset: (datasetId: string, dataset: Partial<EvaluationDataset>) =>
    put<EvaluationDataset>(`/eval-center/datasets/${datasetId}`, dataset),

  deleteDataset: (datasetId: string) => remove<void>(`/eval-center/datasets/${datasetId}`),

  /* -------------------------------------------------------- Evaluation runs */
  runs: async () => (await get<EvaluationRunResponse>('/eval-center/runs')).runs,

  run: (runId: string) => get<EvaluationRun>(`/eval-center/runs/${runId}`),

  executeEvaluation: (payload: {
    datasetId: string;
    model: string;
    name?: string;
    promptVersion?: string;
    benchmarkId?: string;
  }) => post<EvaluationRun>('/eval-center/runs', payload),

  cancelRun: (runId: string) => post<EvaluationRun>(`/eval-center/runs/${runId}/cancel`, {}),

  scorecardForRun: (runId: string) =>
    get<QualityScorecard>(`/eval-center/runs/${runId}/scorecard`),

  /* ------------------------------------------------------------ Benchmarks */
  benchmarks: async () => (await get<BenchmarkResponse>('/eval-center/benchmarks')).benchmarks,

  benchmarkResults: async (benchmarkId: string) =>
    (await get<BenchmarkResultResponse>(`/eval-center/benchmarks/${benchmarkId}/results`)).results,

  /* ----------------------------------------------------------- Experiments */
  experiments: async () =>
    (await get<ExperimentResponse>('/eval-center/experiments')).experiments,

  /* ------------------------------------------------------------ Scorecards */
  scorecards: async () => (await get<ScorecardResponse>('/eval-center/scorecards')).scorecards,

  /* ----------------------------------------------------------- Leaderboard */
  leaderboard: async () => (await get<LeaderboardResponse>('/eval-center/leaderboard')).entries,

  /* --------------------------------------------------------------- Reports */
  reports: async () => (await get<ReportResponse>('/eval-center/reports')).reports,

  report: (reportId: string) => get<EvaluationReport>(`/eval-center/reports/${reportId}`),

  exportReport: (reportId: string) => get(`/eval-center/reports/${reportId}/export`),

  /* --------------------------------------------------------------- Search */
  search: (query: string) =>
    get<EvaluationSearchResult>('/eval-center/search', { q: query }),
};
