'use client';

/**
 * Central LLMOps Center state (Sprint 8).
 *
 * The page and its six panels stay presentational; every fetch and mutation
 * lives here. Loads everything in parallel on mount and after each mutation —
 * the LLMOps Center has one combined dashboard rather than per-panel refresh,
 * so a save simply reloads the whole picture.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import llmOpsService from '@/services/llmops';
import type {
  AIModel,
  BenchmarkResult,
  Dataset,
  EvaluationRun,
  Experiment,
  GPUResource,
  LLMOpsDashboard,
  ModelDeployment,
  PromptTemplate,
} from '@/types/llmops';

export interface UseLLMOpsResult {
  dashboard: LLMOpsDashboard | null;
  models: AIModel[];
  deployments: ModelDeployment[];
  experiments: Experiment[];
  datasets: Dataset[];
  promptTemplates: PromptTemplate[];
  evaluations: EvaluationRun[];
  benchmarks: BenchmarkResult[];
  gpuResources: GPUResource[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  refresh: () => Promise<void>;

  registerModel: (model: Partial<AIModel>) => Promise<void>;
  updateModel: (modelId: string, model: Partial<AIModel>) => Promise<void>;
  deleteModel: (modelId: string) => Promise<void>;

  deployModel: (deployment: Partial<ModelDeployment>) => Promise<void>;
  restartDeployment: (deploymentId: string) => Promise<void>;
  stopDeployment: (deploymentId: string) => Promise<void>;
  deleteDeployment: (deploymentId: string) => Promise<void>;

  createExperiment: (experiment: Partial<Experiment>) => Promise<void>;
  stopExperiment: (experimentId: string) => Promise<void>;

  uploadDataset: (dataset: Partial<Dataset>) => Promise<void>;
  updateDataset: (datasetId: string, dataset: Partial<Dataset>) => Promise<void>;
  deleteDataset: (datasetId: string) => Promise<void>;

  createPromptTemplate: (template: Partial<PromptTemplate>) => Promise<void>;

  runEvaluation: (evaluation: Partial<EvaluationRun>) => Promise<void>;
}

export function useLLMOps(): UseLLMOpsResult {
  const [dashboard, setDashboard] = useState<LLMOpsDashboard | null>(null);
  const [models, setModels] = useState<AIModel[]>([]);
  const [deployments, setDeployments] = useState<ModelDeployment[]>([]);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplate[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationRun[]>([]);
  const [benchmarks, setBenchmarks] = useState<BenchmarkResult[]>([]);
  const [gpuResources, setGPUResources] = useState<GPUResource[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // `loading` gates the full-screen spinner that replaces the tabbed content.
  // Right for the first fetch; wrong for the refresh every mutation also
  // triggers — toggling it there would unmount and remount every panel,
  // wiping local state (an open dialog, a dropdown pick) just to redraw a
  // table row. Only the first call blanks the page.
  const loadedOnce = useRef(false);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setError(null);

      const [dash, modelData, deploymentData, experimentData, datasetData, prompts, evals, marks, gpus] =
        await Promise.all([
          llmOpsService.dashboard(),
          llmOpsService.models(),
          llmOpsService.deployments(),
          llmOpsService.experiments(),
          llmOpsService.datasets(),
          llmOpsService.promptTemplates(),
          llmOpsService.evaluations(),
          llmOpsService.benchmarks(),
          llmOpsService.gpuResources(),
        ]);

      setDashboard(dash);
      setModels(modelData);
      setDeployments(deploymentData);
      setExperiments(experimentData);
      setDatasets(datasetData);
      setPromptTemplates(prompts);
      setEvaluations(evals);
      setBenchmarks(marks);
      setGPUResources(gpus);
    } catch (err) {
      console.error(err);
      setError('Unable to load LLMOps data.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function execute(action: () => Promise<void>) {
    try {
      setSaving(true);
      await action();
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  return {
    dashboard,
    models,
    deployments,
    experiments,
    datasets,
    promptTemplates,
    evaluations,
    benchmarks,
    gpuResources,
    loading,
    saving,
    error,
    refresh,

    registerModel: (model) =>
      execute(() => llmOpsService.registerModel(model).then(() => undefined)),
    updateModel: (id, model) =>
      execute(() => llmOpsService.updateModel(id, model).then(() => undefined)),
    deleteModel: (id) => execute(() => llmOpsService.deleteModel(id)),

    deployModel: (deployment) =>
      execute(() => llmOpsService.deployModel(deployment).then(() => undefined)),
    restartDeployment: (id) => execute(() => llmOpsService.restartDeployment(id)),
    stopDeployment: (id) => execute(() => llmOpsService.stopDeployment(id)),
    deleteDeployment: (id) => execute(() => llmOpsService.deleteDeployment(id)),

    createExperiment: (experiment) =>
      execute(() => llmOpsService.createExperiment(experiment).then(() => undefined)),
    stopExperiment: (id) => execute(() => llmOpsService.stopExperiment(id)),

    uploadDataset: (dataset) =>
      execute(() => llmOpsService.uploadDataset(dataset).then(() => undefined)),
    updateDataset: (id, dataset) =>
      execute(() => llmOpsService.updateDataset(id, dataset).then(() => undefined)),
    deleteDataset: (id) => execute(() => llmOpsService.deleteDataset(id)),

    createPromptTemplate: (template) =>
      execute(() => llmOpsService.createPromptTemplate(template).then(() => undefined)),

    runEvaluation: (evaluation) =>
      execute(() => llmOpsService.runEvaluation(evaluation).then(() => undefined)),
  };
}
