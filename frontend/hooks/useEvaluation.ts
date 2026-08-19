'use client';

import * as React from 'react';

import { evaluationApi } from '@/services/evaluation';
import type {
  Benchmark,
  BenchmarkResult,
  EvaluationDashboard,
  EvaluationDataset,
  EvaluationReport,
  EvaluationRun,
  EvaluationSearchResult,
  Experiment,
  LeaderboardEntry,
  QualityScorecard,
} from '@/types/evaluation';

export interface UseEvaluationResult {
  dashboard: EvaluationDashboard | null;
  datasets: EvaluationDataset[];
  runs: EvaluationRun[];
  benchmarks: Benchmark[];
  experiments: Experiment[];
  scorecards: QualityScorecard[];
  leaderboard: LeaderboardEntry[];
  reports: EvaluationReport[];

  loading: boolean;
  refreshing: boolean;
  error: string | null;
  executing: boolean;

  refresh: () => Promise<void>;
  createDataset: (dataset: Partial<EvaluationDataset>) => Promise<void>;
  updateDataset: (datasetId: string, dataset: Partial<EvaluationDataset>) => Promise<void>;
  deleteDataset: (datasetId: string) => Promise<void>;
  executeEvaluation: (payload: {
    datasetId: string;
    model: string;
    name?: string;
    promptVersion?: string;
    benchmarkId?: string;
  }) => Promise<EvaluationRun | undefined>;
  cancelRun: (runId: string) => Promise<void>;
  benchmarkResults: (benchmarkId: string) => Promise<BenchmarkResult[]>;
  search: (query: string) => Promise<EvaluationSearchResult | undefined>;
}

const message = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

/**
 * Central state for the AI Evaluation & Benchmarking Center. One `refresh()`
 * pulls the dashboard alongside every panel's data — datasets, runs,
 * benchmarks, experiments, scorecards, leaderboard, reports — so the KPI
 * cards and the tabs below them always describe the same moment, the same
 * reasoning `useObservability`/`useRuntime` use.
 */
export function useEvaluation(): UseEvaluationResult {
  const [dashboard, setDashboard] = React.useState<EvaluationDashboard | null>(null);
  const [datasets, setDatasets] = React.useState<EvaluationDataset[]>([]);
  const [runs, setRuns] = React.useState<EvaluationRun[]>([]);
  const [benchmarks, setBenchmarks] = React.useState<Benchmark[]>([]);
  const [experiments, setExperiments] = React.useState<Experiment[]>([]);
  const [scorecards, setScorecards] = React.useState<QualityScorecard[]>([]);
  const [leaderboard, setLeaderboard] = React.useState<LeaderboardEntry[]>([]);
  const [reports, setReports] = React.useState<EvaluationReport[]>([]);

  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [executing, setExecuting] = React.useState(false);

  const refresh = React.useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const [dash, ds, rs, bm, ex, sc, lb, rp] = await Promise.all([
        evaluationApi.dashboard(),
        evaluationApi.datasets(),
        evaluationApi.runs(),
        evaluationApi.benchmarks(),
        evaluationApi.experiments(),
        evaluationApi.scorecards(),
        evaluationApi.leaderboard(),
        evaluationApi.reports(),
      ]);
      setDashboard(dash);
      setDatasets(ds);
      setRuns(rs);
      setBenchmarks(bm);
      setExperiments(ex);
      setScorecards(sc);
      setLeaderboard(lb);
      setReports(rp);
    } catch (err) {
      setError(message(err, 'Unable to load evaluation data.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const createDataset = React.useCallback(
    async (dataset: Partial<EvaluationDataset>) => {
      await evaluationApi.createDataset(dataset);
      await refresh();
    },
    [refresh],
  );

  const updateDataset = React.useCallback(
    async (datasetId: string, dataset: Partial<EvaluationDataset>) => {
      await evaluationApi.updateDataset(datasetId, dataset);
      await refresh();
    },
    [refresh],
  );

  const deleteDataset = React.useCallback(
    async (datasetId: string) => {
      await evaluationApi.deleteDataset(datasetId);
      await refresh();
    },
    [refresh],
  );

  const executeEvaluation = React.useCallback(
    async (payload: {
      datasetId: string;
      model: string;
      name?: string;
      promptVersion?: string;
      benchmarkId?: string;
    }) => {
      setExecuting(true);
      setError(null);
      try {
        const run = await evaluationApi.executeEvaluation(payload);
        await refresh();
        return run;
      } catch (err) {
        setError(message(err, 'Evaluation run failed.'));
        return undefined;
      } finally {
        setExecuting(false);
      }
    },
    [refresh],
  );

  const cancelRun = React.useCallback(
    async (runId: string) => {
      await evaluationApi.cancelRun(runId);
      await refresh();
    },
    [refresh],
  );

  const benchmarkResults = React.useCallback(
    (benchmarkId: string) => evaluationApi.benchmarkResults(benchmarkId),
    [],
  );

  const search = React.useCallback(async (query: string) => {
    try {
      return await evaluationApi.search(query);
    } catch (err) {
      setError(message(err, 'Search failed.'));
      return undefined;
    }
  }, []);

  return {
    dashboard,
    datasets,
    runs,
    benchmarks,
    experiments,
    scorecards,
    leaderboard,
    reports,
    loading,
    refreshing,
    error,
    executing,
    refresh,
    createDataset,
    updateDataset,
    deleteDataset,
    executeEvaluation,
    cancelRun,
    benchmarkResults,
    search,
  };
}
