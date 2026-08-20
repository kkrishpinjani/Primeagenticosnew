'use client';

/**
 * AI Platform Engineering & DevOps API layer (Sprint 17).
 *
 * Named `platformEngineering`, not `platform` — `services/platformApi.ts`
 * already exists for the unrelated Sprint 6/7 marketplace/admin domain.
 * Same class-with-singleton shape as `services/finops.ts`.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  Deployment,
  DeploymentResponse,
  GitRepository,
  GitRepositoryResponse,
  KubernetesCluster,
  KubernetesClusterResponse,
  Pipeline,
  PipelineResponse,
  PlatformEngineeringDashboard,
  PlatformReport,
  PlatformReportResponse,
} from '@/types/platformEngineering';

class PlatformEngineeringService {
  /* ========================================================== Dashboard */

  async dashboard(): Promise<PlatformEngineeringDashboard> {
    return get<PlatformEngineeringDashboard>('/platform-engineering/dashboard');
  }

  /* =========================================================== Pipelines */

  async pipelines(): Promise<Pipeline[]> {
    return (await get<PipelineResponse>('/platform-engineering/pipelines')).pipelines;
  }

  async createPipeline(pipeline: Partial<Pipeline>): Promise<Pipeline> {
    return post<Pipeline>('/platform-engineering/pipelines', pipeline);
  }

  async updatePipeline(pipelineId: string, pipeline: Partial<Pipeline>): Promise<Pipeline> {
    return put<Pipeline>(`/platform-engineering/pipelines/${pipelineId}`, pipeline);
  }

  async deletePipeline(pipelineId: string): Promise<void> {
    await remove<void>(`/platform-engineering/pipelines/${pipelineId}`);
  }

  async runPipeline(pipelineId: string): Promise<Pipeline> {
    return post<Pipeline>(`/platform-engineering/pipelines/${pipelineId}/run`, {});
  }

  async cancelPipeline(pipelineId: string): Promise<Pipeline> {
    return post<Pipeline>(`/platform-engineering/pipelines/${pipelineId}/cancel`, {});
  }

  /* =============================================================== GitOps */

  async repositories(): Promise<GitRepository[]> {
    return (await get<GitRepositoryResponse>('/platform-engineering/repositories')).repositories;
  }

  async syncRepository(repositoryId: string): Promise<GitRepository> {
    return post<GitRepository>(`/platform-engineering/repositories/${repositoryId}/sync`, {});
  }

  /* =========================================================== Deployments */

  async deployments(): Promise<Deployment[]> {
    return (await get<DeploymentResponse>('/platform-engineering/deployments')).deployments;
  }

  async deploy(deploymentId: string): Promise<Deployment> {
    return post<Deployment>(`/platform-engineering/deployments/${deploymentId}/deploy`, {});
  }

  async rollback(deploymentId: string): Promise<Deployment> {
    return post<Deployment>(`/platform-engineering/deployments/${deploymentId}/rollback`, {});
  }

  /* =========================================================== Kubernetes */

  async clusters(): Promise<KubernetesCluster[]> {
    return (await get<KubernetesClusterResponse>('/platform-engineering/clusters')).clusters;
  }

  async refreshCluster(clusterId: string): Promise<KubernetesCluster> {
    return post<KubernetesCluster>(`/platform-engineering/clusters/${clusterId}/refresh`, {});
  }

  /* =============================================================== Reports */

  async reports(): Promise<PlatformReport[]> {
    return (await get<PlatformReportResponse>('/platform-engineering/reports')).reports;
  }

  async generateReport(reportType: string): Promise<PlatformReport> {
    return post<PlatformReport>('/platform-engineering/reports', { reportType });
  }
}

const platformEngineeringService = new PlatformEngineeringService();

export default platformEngineeringService;
