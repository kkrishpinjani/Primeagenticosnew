'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import researchService from '@/services/research';

import type {
  ABTest,
  DatasetVersion,
  Experiment,
  ExperimentRun,
  HyperparameterTrial,
  PromptVariant,
  ResearchDashboard,
  ResearchReport,
} from '@/types/research';

export interface UseResearchResult {
  dashboard: ResearchDashboard | null;
  experiments: Experiment[];
  runs: ExperimentRun[];
  trials: HyperparameterTrial[];
  promptVariants: PromptVariant[];
  datasetVersions: DatasetVersion[];
  abTests: ABTest[];
  reports: ResearchReport[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;

  refresh(): Promise<void>;
  createExperiment(experiment: Partial<Experiment>): Promise<void>;
  runExperiment(experimentId: string): Promise<void>;
  archiveExperiment(experimentId: string): Promise<void>;
  logTrial(trial: Partial<HyperparameterTrial>): Promise<void>;
  createABTest(test: Partial<ABTest>): Promise<void>;
  runABTest(testId: string): Promise<void>;
  generateReport(reportType: string): Promise<void>;
}

export function useResearch(): UseResearchResult {
  const [dashboard, setDashboard] = useState<ResearchDashboard | null>(null);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [runs, setRuns] = useState<ExperimentRun[]>([]);
  const [trials, setTrials] = useState<HyperparameterTrial[]>([]);
  const [promptVariants, setPromptVariants] = useState<PromptVariant[]>([]);
  const [datasetVersions, setDatasetVersions] = useState<DatasetVersion[]>([]);
  const [abTests, setAbTests] = useState<ABTest[]>([]);
  const [reports, setReports] = useState<ResearchReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the first load should blank the whole page — a mutation's own
  // post-write `refresh()` must not unmount every tab's local state. See
  // the identical fix in `usePlatformEngineering.ts` / `useFinOps.ts`.
  const loadedOnce = useRef(false);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setRefreshing(true);
      setError(null);

      const [dashboard, experiments, runs, trials, promptVariants, datasetVersions, abTests, reports] =
        await Promise.all([
          researchService.dashboard(),
          researchService.experiments(),
          researchService.runs(),
          researchService.trials(),
          researchService.promptVariants(),
          researchService.datasetVersions(),
          researchService.abTests(),
          researchService.reports(),
        ]);

      setDashboard(dashboard);
      setExperiments(experiments);
      setRuns(runs);
      setTrials(trials);
      setPromptVariants(promptVariants);
      setDatasetVersions(datasetVersions);
      setAbTests(abTests);
      setReports(reports);
    } catch (err) {
      console.error(err);
      setError('Unable to load research studio data.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createExperiment = useCallback(
    async (experiment: Partial<Experiment>) => {
      await researchService.createExperiment(experiment);
      await refresh();
    },
    [refresh],
  );

  const runExperiment = useCallback(
    async (experimentId: string) => {
      await researchService.runExperiment(experimentId);
      await refresh();
    },
    [refresh],
  );

  const archiveExperiment = useCallback(
    async (experimentId: string) => {
      await researchService.archiveExperiment(experimentId);
      await refresh();
    },
    [refresh],
  );

  const logTrial = useCallback(
    async (trial: Partial<HyperparameterTrial>) => {
      await researchService.logTrial(trial);
      await refresh();
    },
    [refresh],
  );

  const createABTest = useCallback(
    async (test: Partial<ABTest>) => {
      await researchService.createABTest(test);
      await refresh();
    },
    [refresh],
  );

  const runABTest = useCallback(
    async (testId: string) => {
      await researchService.runABTest(testId);
      await refresh();
    },
    [refresh],
  );

  const generateReport = useCallback(
    async (reportType: string) => {
      await researchService.generateReport(reportType);
      await refresh();
    },
    [refresh],
  );

  return {
    dashboard,
    experiments,
    runs,
    trials,
    promptVariants,
    datasetVersions,
    abTests,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    createExperiment,
    runExperiment,
    archiveExperiment,
    logTrial,
    createABTest,
    runABTest,
    generateReport,
  };
}
