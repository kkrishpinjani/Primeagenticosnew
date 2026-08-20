/**
 * AI Platform Engineering & DevOps domain models (Sprint 17).
 *
 * Named `platformEngineering`, not `platform` — `types/platform.ts` already
 * owns that name (Sprint 6/7: marketplace listings, admin users, roles).
 *
 * Mirrors `backend/app/schemas/platform_engineering.py` field for field.
 * `GitRepository`, `Deployment` and `KubernetesCluster` are read-only — the
 * backend derives every one of them live from real state elsewhere in the
 * platform (this repo's actual git state, real LLMOps deployments, real GPU
 * inventory and a real Ollama reachability check) rather than storing a
 * second copy, so there is no create/update/delete for any of them here.
 */

export type PipelineStatus = 'Pending' | 'Running' | 'Succeeded' | 'Failed' | 'Cancelled';

export type PipelineStage =
  | 'Checkout'
  | 'Build'
  | 'Test'
  | 'SecurityScan'
  | 'Package'
  | 'Containerize'
  | 'Deploy'
  | 'Approval';

export type DeploymentStrategy = 'Rolling' | 'BlueGreen' | 'Canary' | 'Recreate';

export type DeploymentStatus = 'Pending' | 'Deploying' | 'Running' | 'Failed' | 'RolledBack';

export type EnvironmentType = 'Development' | 'QA' | 'Staging' | 'Production';

export type GitProvider = 'GitHub' | 'GitLab' | 'AzureDevOps' | 'Bitbucket' | 'Local';

export type GitSyncStatus = 'Synced' | 'OutOfSync' | 'Unknown';

export type ClusterHealth = 'Healthy' | 'Warning' | 'Critical';

export type PlatformReportType = 'Executive' | 'Deployment' | 'Pipeline' | 'Cluster' | 'Release' | 'DORA';

/* ============================================================== Dashboard */

export interface PlatformEngineeringDashboard {
  platformHealthScore: number;
  activeDeployments: number;
  successfulPipelines: number;
  failedPipelines: number;
  healthyClusters: number;
  releaseFrequency: number;
}

/* =============================================================== Pipeline */

export interface Pipeline {
  pipelineId: string;
  name: string;
  repository: string;
  branch: string;
  stage: PipelineStage;
  status: PipelineStatus;
  startedAt?: string | null;
  finishedAt?: string | null;
  durationSeconds: number;
}

/* =========================================================== Git Repository */

export interface GitRepository {
  repositoryId: string;
  provider: GitProvider;
  name: string;
  defaultBranch: string;
  latestCommit: string;
  syncStatus: GitSyncStatus;
}

/* =============================================================== Deployment */

export interface Deployment {
  deploymentId: string;
  application: string;
  environment: EnvironmentType;
  strategy: DeploymentStrategy;
  status: DeploymentStatus;
  version: string;
  deployedBy: string;
  deployedAt: string;
}

/* ========================================================= Kubernetes Cluster */

export interface KubernetesCluster {
  clusterId: string;
  name: string;
  provider: string;
  version: string;
  nodeCount: number;
  namespaceCount: number;
  podCount: number;
  gpuNodes: number;
  cpuUtilization: number;
  memoryUtilization: number;
  health: ClusterHealth;
}

/* =============================================================== Platform Report */

export interface PlatformReport {
  reportId: string;
  title: string;
  reportType: string;
  generatedBy: string;
  generatedAt: string;
  summary: string;
}

/* ============================================================= API Responses */

export interface PipelineResponse {
  pipelines: Pipeline[];
}

export interface GitRepositoryResponse {
  repositories: GitRepository[];
}

export interface DeploymentResponse {
  deployments: Deployment[];
}

export interface KubernetesClusterResponse {
  clusters: KubernetesCluster[];
}

export interface PlatformReportResponse {
  reports: PlatformReport[];
}
