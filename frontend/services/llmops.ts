'use client';

/**
 * LLMOps & AI Model Lifecycle API layer (Sprint 8).
 *
 * Same class-with-singleton shape as `services/integration.ts`, built on the
 * shared `services/api` helpers so it inherits the bearer-token interceptor
 * and single-flight refresh for free.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  AIModel,
  BenchmarkResponse,
  BenchmarkResult,
  Dataset,
  DatasetListResponse,
  DeploymentListResponse,
  EvaluationResponse,
  EvaluationRun,
  Experiment,
  ExperimentListResponse,
  GPUResource,
  GPUResourceResponse,
  LLMOpsDashboard,
  ModelDeployment,
  ModelListResponse,
  PromptTemplate,
  PromptTemplateResponse,
  PromptVersion,
  PromptVersionResponse,
} from '@/types/llmops';

class LLMOpsService {
  /* ========================================================== Dashboard */

  async dashboard(): Promise<LLMOpsDashboard> {
    return get<LLMOpsDashboard>('/llmops/dashboard');
  }

  /* ============================================================= Models */

  async models(): Promise<AIModel[]> {
    return (await get<ModelListResponse>('/llmops/models')).models;
  }

  async registerModel(model: Partial<AIModel>): Promise<AIModel> {
    return post<AIModel>('/llmops/models', model);
  }

  async updateModel(modelId: string, model: Partial<AIModel>): Promise<AIModel> {
    return put<AIModel>(`/llmops/models/${modelId}`, model);
  }

  async deleteModel(modelId: string): Promise<void> {
    await remove<void>(`/llmops/models/${modelId}`);
  }

  /* ======================================================== Deployments */

  async deployments(): Promise<ModelDeployment[]> {
    return (await get<DeploymentListResponse>('/llmops/deployments')).deployments;
  }

  async deployModel(deployment: Partial<ModelDeployment>): Promise<ModelDeployment> {
    return post<ModelDeployment>('/llmops/deployments', deployment);
  }

  async updateDeployment(
    deploymentId: string,
    deployment: Partial<ModelDeployment>,
  ): Promise<ModelDeployment> {
    return put<ModelDeployment>(`/llmops/deployments/${deploymentId}`, deployment);
  }

  async stopDeployment(deploymentId: string): Promise<void> {
    await post<void>(`/llmops/deployments/${deploymentId}/stop`, {});
  }

  async restartDeployment(deploymentId: string): Promise<void> {
    await post<void>(`/llmops/deployments/${deploymentId}/restart`, {});
  }

  async deleteDeployment(deploymentId: string): Promise<void> {
    await remove<void>(`/llmops/deployments/${deploymentId}`);
  }

  /* ======================================================== Experiments */

  async experiments(): Promise<Experiment[]> {
    return (await get<ExperimentListResponse>('/llmops/experiments')).experiments;
  }

  async createExperiment(experiment: Partial<Experiment>): Promise<Experiment> {
    return post<Experiment>('/llmops/experiments', experiment);
  }

  async stopExperiment(experimentId: string): Promise<void> {
    await post<void>(`/llmops/experiments/${experimentId}/stop`, {});
  }

  /* =========================================================== Datasets */

  async datasets(): Promise<Dataset[]> {
    return (await get<DatasetListResponse>('/llmops/datasets')).datasets;
  }

  async uploadDataset(dataset: Partial<Dataset>): Promise<Dataset> {
    return post<Dataset>('/llmops/datasets', dataset);
  }

  async updateDataset(datasetId: string, dataset: Partial<Dataset>): Promise<Dataset> {
    return put<Dataset>(`/llmops/datasets/${datasetId}`, dataset);
  }

  async deleteDataset(datasetId: string): Promise<void> {
    await remove<void>(`/llmops/datasets/${datasetId}`);
  }

  /* ==================================================== Prompt templates */

  async promptTemplates(): Promise<PromptTemplate[]> {
    return (await get<PromptTemplateResponse>('/llmops/prompts')).templates;
  }

  async promptVersions(templateId: string): Promise<PromptVersion[]> {
    return (await get<PromptVersionResponse>(`/llmops/prompts/${templateId}/versions`)).versions;
  }

  async createPromptTemplate(template: Partial<PromptTemplate>): Promise<PromptTemplate> {
    return post<PromptTemplate>('/llmops/prompts', template);
  }

  async createPromptVersion(
    templateId: string,
    version: Partial<PromptVersion>,
  ): Promise<PromptVersion> {
    return post<PromptVersion>(`/llmops/prompts/${templateId}/versions`, version);
  }

  /* ========================================================= Evaluation */

  async evaluations(): Promise<EvaluationRun[]> {
    return (await get<EvaluationResponse>('/llmops/evaluations')).evaluations;
  }

  async runEvaluation(evaluation: Partial<EvaluationRun>): Promise<EvaluationRun> {
    return post<EvaluationRun>('/llmops/evaluations', evaluation);
  }

  async benchmarks(): Promise<BenchmarkResult[]> {
    return (await get<BenchmarkResponse>('/llmops/benchmarks')).benchmarks;
  }

  /* ====================================================== Infrastructure */

  async gpuResources(): Promise<GPUResource[]> {
    return (await get<GPUResourceResponse>('/llmops/gpus')).resources;
  }
}

const llmOpsService = new LLMOpsService();

export default llmOpsService;
