'use client';

/**
 * DSPy pillar state/orchestration hook (Sprint 23).
 *
 * Every DSPy component (the native `/dspy` workspace and the `/dspy/console`
 * builder — two views of the same real data) reads and mutates through this
 * hook rather than calling `dspyService` directly, same boundary
 * `useCrewAi.ts`/`useN8n.ts` draw.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import dspyService from '@/services/dspy';
import type {
  DspyDashboard,
  DspyDataset,
  DspyDatasetPayload,
  DspyEvaluationRun,
  DspyExecution,
  DspyInsights,
  DspyLogEvent,
  DspyMetricName,
  DspyOptimizationRun,
  DspyOptimizerName,
  DspyProgram,
  DspyProgramPayload,
} from '@/types/dspy';

export interface UseDspyResult {
  /* Dashboard */
  dashboard: DspyDashboard | null;
  insights: DspyInsights | null;

  /* Programs */
  programs: DspyProgram[];
  selectedProgramId: string | null;
  selectedProgram: DspyProgram | null;
  selectProgram: (programId: string | null) => void;
  createProgram: (data: DspyProgramPayload) => Promise<DspyProgram>;
  updateProgram: (programId: string, data: DspyProgramPayload) => Promise<DspyProgram>;
  deleteProgram: (programId: string) => Promise<void>;

  /* Datasets */
  datasets: DspyDataset[];
  createDataset: (data: DspyDatasetPayload) => Promise<DspyDataset>;
  updateDataset: (datasetId: string, data: DspyDatasetPayload) => Promise<DspyDataset>;
  deleteDataset: (datasetId: string) => Promise<void>;

  /* Execution console */
  running: boolean;
  lastExecution: DspyExecution | null;
  executeProgram: (programId: string, inputs: Record<string, unknown>) => Promise<DspyExecution>;
  clearLastExecution: () => void;

  /* Evaluation */
  evaluating: boolean;
  lastEvaluation: DspyEvaluationRun | null;
  evaluateProgram: (programId: string, datasetId: string, metric: DspyMetricName) => Promise<DspyEvaluationRun>;
  evaluationRuns: DspyEvaluationRun[];
  refreshEvaluations: (programId: string) => Promise<void>;

  /* Optimization */
  optimizing: boolean;
  lastOptimization: DspyOptimizationRun | null;
  optimizeProgram: (
    programId: string,
    datasetId: string,
    optimizer: DspyOptimizerName,
    metric: DspyMetricName,
    maxDemos?: number,
  ) => Promise<DspyOptimizationRun>;
  optimizationRuns: DspyOptimizationRun[];
  refreshOptimizations: (programId: string) => Promise<void>;

  /* Execution history / traces */
  executions: DspyExecution[];
  totalExecutions: number;
  loadingExecutions: boolean;
  refreshExecutions: (page?: number) => Promise<void>;
  programExecutions: DspyExecution[];
  refreshProgramExecutions: (programId: string) => Promise<void>;

  /* Logs */
  logs: DspyLogEvent[];
  loadingLogs: boolean;
  refreshLogs: () => Promise<void>;

  /* Global */
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  clearError: () => void;
}

export function useDspy(): UseDspyResult {
  const [dashboard, setDashboard] = useState<DspyDashboard | null>(null);
  const [insights, setInsights] = useState<DspyInsights | null>(null);
  const [programs, setPrograms] = useState<DspyProgram[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [datasets, setDatasets] = useState<DspyDataset[]>([]);

  const [running, setRunning] = useState(false);
  const [lastExecution, setLastExecution] = useState<DspyExecution | null>(null);

  const [evaluating, setEvaluating] = useState(false);
  const [lastEvaluation, setLastEvaluation] = useState<DspyEvaluationRun | null>(null);
  const [evaluationRuns, setEvaluationRuns] = useState<DspyEvaluationRun[]>([]);

  const [optimizing, setOptimizing] = useState(false);
  const [lastOptimization, setLastOptimization] = useState<DspyOptimizationRun | null>(null);
  const [optimizationRuns, setOptimizationRuns] = useState<DspyOptimizationRun[]>([]);

  const [executions, setExecutions] = useState<DspyExecution[]>([]);
  const [totalExecutions, setTotalExecutions] = useState(0);
  const [loadingExecutions, setLoadingExecutions] = useState(false);
  const [programExecutions, setProgramExecutions] = useState<DspyExecution[]>([]);

  const [logs, setLogs] = useState<DspyLogEvent[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadedOnce = useRef(false);

  const clearError = useCallback(() => setError(null), []);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setRefreshing(true);
      setError(null);

      const [programsData, datasetsData, dashboardData, insightsData, executionsData] = await Promise.all([
        dspyService.programs(),
        dspyService.datasets(),
        dspyService.dashboard(),
        dspyService.insights(),
        dspyService.executions(1, 50),
      ]);

      setPrograms(programsData);
      setDatasets(datasetsData);
      setDashboard(dashboardData);
      setInsights(insightsData);
      setExecutions(executionsData.executions);
      setTotalExecutions(executionsData.total);
    } catch (err) {
      console.error(err);
      setError('Unable to load the DSPy workspace.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!selectedProgramId && programs.length > 0) {
      setSelectedProgramId(programs[0].programId);
    } else if (selectedProgramId && !programs.some((p) => p.programId === selectedProgramId)) {
      setSelectedProgramId(programs[0]?.programId ?? null);
    }
  }, [programs, selectedProgramId]);

  const selectedProgram = programs.find((p) => p.programId === selectedProgramId) ?? null;

  /* ============================================================= Programs */

  const createProgram = useCallback(
    async (data: DspyProgramPayload) => {
      const created = await dspyService.createProgram(data);
      await refresh();
      setSelectedProgramId(created.programId);
      return created;
    },
    [refresh],
  );

  const updateProgram = useCallback(
    async (programId: string, data: DspyProgramPayload) => {
      const updated = await dspyService.updateProgram(programId, data);
      await refresh();
      return updated;
    },
    [refresh],
  );

  const deleteProgram = useCallback(
    async (programId: string) => {
      await dspyService.deleteProgram(programId);
      if (selectedProgramId === programId) setSelectedProgramId(null);
      await refresh();
    },
    [refresh, selectedProgramId],
  );

  /* ============================================================= Datasets */

  const createDataset = useCallback(async (data: DspyDatasetPayload) => {
    const created = await dspyService.createDataset(data);
    setDatasets((current) => [created, ...current]);
    return created;
  }, []);

  const updateDataset = useCallback(async (datasetId: string, data: DspyDatasetPayload) => {
    const updated = await dspyService.updateDataset(datasetId, data);
    setDatasets((current) => current.map((d) => (d.datasetId === datasetId ? updated : d)));
    return updated;
  }, []);

  const deleteDataset = useCallback(async (datasetId: string) => {
    await dspyService.deleteDataset(datasetId);
    setDatasets((current) => current.filter((d) => d.datasetId !== datasetId));
  }, []);

  /* =========================================================== Execution */

  const executeProgram = useCallback(
    async (programId: string, inputs: Record<string, unknown>) => {
      try {
        setRunning(true);
        setLastExecution(null);
        const result = await dspyService.execute(programId, inputs);
        setLastExecution(result);
        return result;
      } finally {
        setRunning(false);
        await refresh();
      }
    },
    [refresh],
  );

  const clearLastExecution = useCallback(() => setLastExecution(null), []);

  const refreshExecutions = useCallback(async (page = 1) => {
    try {
      setLoadingExecutions(true);
      const response = await dspyService.executions(page, 50);
      setExecutions(response.executions);
      setTotalExecutions(response.total);
    } finally {
      setLoadingExecutions(false);
    }
  }, []);

  const refreshProgramExecutions = useCallback(async (programId: string) => {
    setProgramExecutions(await dspyService.programExecutions(programId));
  }, []);

  /* =========================================================== Evaluation */

  const evaluateProgram = useCallback(
    async (programId: string, datasetId: string, metric: DspyMetricName) => {
      try {
        setEvaluating(true);
        setLastEvaluation(null);
        const result = await dspyService.evaluate(programId, datasetId, metric);
        setLastEvaluation(result);
        setEvaluationRuns((current) => [result, ...current]);
        return result;
      } finally {
        setEvaluating(false);
        await refresh();
      }
    },
    [refresh],
  );

  const refreshEvaluations = useCallback(async (programId: string) => {
    setEvaluationRuns(await dspyService.evaluations(programId));
  }, []);

  /* ========================================================= Optimization */

  const optimizeProgram = useCallback(
    async (programId: string, datasetId: string, optimizer: DspyOptimizerName, metric: DspyMetricName, maxDemos = 4) => {
      try {
        setOptimizing(true);
        setLastOptimization(null);
        const result = await dspyService.optimize(programId, datasetId, optimizer, metric, maxDemos);
        setLastOptimization(result);
        setOptimizationRuns((current) => [result, ...current]);
        return result;
      } finally {
        setOptimizing(false);
        await refresh();
      }
    },
    [refresh],
  );

  const refreshOptimizations = useCallback(async (programId: string) => {
    setOptimizationRuns(await dspyService.optimizations(programId));
  }, []);

  /* =============================================================== Logs */

  const refreshLogs = useCallback(async () => {
    try {
      setLoadingLogs(true);
      setLogs((await dspyService.logs()).events);
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  return {
    dashboard,
    insights,
    programs,
    selectedProgramId,
    selectedProgram,
    selectProgram: setSelectedProgramId,
    createProgram,
    updateProgram,
    deleteProgram,
    datasets,
    createDataset,
    updateDataset,
    deleteDataset,
    running,
    lastExecution,
    executeProgram,
    clearLastExecution,
    evaluating,
    lastEvaluation,
    evaluateProgram,
    evaluationRuns,
    refreshEvaluations,
    optimizing,
    lastOptimization,
    optimizeProgram,
    optimizationRuns,
    refreshOptimizations,
    executions,
    totalExecutions,
    loadingExecutions,
    refreshExecutions,
    programExecutions,
    refreshProgramExecutions,
    logs,
    loadingLogs,
    refreshLogs,
    loading,
    refreshing,
    error,
    refresh,
    clearError,
  };
}

export default useDspy;
