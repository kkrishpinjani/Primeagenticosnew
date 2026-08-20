'use client';

/**
 * AI Experimentation & Research Studio API layer (Sprint 18).
 *
 * Named `research`, not `experiment` — `services/llmops.ts` and the Eval
 * Center service already own that name for their own concepts. Same
 * class-with-singleton shape as `services/platformEngineering.ts`.
 */

import { get, post } from '@/services/api';
import type {
  ABTest,
  ABTestResponse,
  DatasetVersion,
  DatasetVersionResponse,
  Experiment,
  ExperimentResponse,
  ExperimentRun,
  ExperimentRunResponse,
  HyperparameterTrial,
  HyperparameterTrialResponse,
  PromptVariant,
  PromptVariantResponse,
  ResearchDashboard,
  ResearchReport,
  ResearchReportResponse,
} from '@/types/research';

class ResearchService {
  /* ========================================================== Dashboard */

  async dashboard(): Promise<ResearchDashboard> {
    return get<ResearchDashboard>('/research/dashboard');
  }

  /* ========================================================= Experiments */

  async experiments(): Promise<Experiment[]> {
    return (await get<ExperimentResponse>('/research/experiments')).experiments;
  }

  async createExperiment(experiment: Partial<Experiment>): Promise<Experiment> {
    return post<Experiment>('/research/experiments', experiment);
  }

  async runExperiment(experimentId: string): Promise<ExperimentRun> {
    return post<ExperimentRun>(`/research/experiments/${experimentId}/run`, {});
  }

  async archiveExperiment(experimentId: string): Promise<Experiment> {
    return post<Experiment>(`/research/experiments/${experimentId}/archive`, {});
  }

  /* ================================================================ Runs */

  async runs(experimentId?: string): Promise<ExperimentRun[]> {
    const query = experimentId ? `?experimentId=${encodeURIComponent(experimentId)}` : '';
    return (await get<ExperimentRunResponse>(`/research/runs${query}`)).runs;
  }

  /* ======================================================= Hyperparameter */

  async trials(): Promise<HyperparameterTrial[]> {
    return (await get<HyperparameterTrialResponse>('/research/hyperparameter-trials')).trials;
  }

  async logTrial(trial: Partial<HyperparameterTrial>): Promise<HyperparameterTrial> {
    return post<HyperparameterTrial>('/research/hyperparameter-trials', trial);
  }

  /* ========================================================= Prompt Variants */

  async promptVariants(): Promise<PromptVariant[]> {
    return (await get<PromptVariantResponse>('/research/prompt-variants')).prompts;
  }

  /* ======================================================== Dataset Versions */

  async datasetVersions(): Promise<DatasetVersion[]> {
    return (await get<DatasetVersionResponse>('/research/dataset-versions')).datasets;
  }

  /* =============================================================== A/B Tests */

  async abTests(): Promise<ABTest[]> {
    return (await get<ABTestResponse>('/research/ab-tests')).tests;
  }

  async createABTest(test: Partial<ABTest>): Promise<ABTest> {
    return post<ABTest>('/research/ab-tests', test);
  }

  async runABTest(testId: string): Promise<ABTest> {
    return post<ABTest>(`/research/ab-tests/${testId}/run`, {});
  }

  /* =================================================================== Reports */

  async reports(): Promise<ResearchReport[]> {
    return (await get<ResearchReportResponse>('/research/reports')).reports;
  }

  async generateReport(reportType: string): Promise<ResearchReport> {
    return post<ResearchReport>('/research/reports', { reportType });
  }
}

const researchService = new ResearchService();

export default researchService;
