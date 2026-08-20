"""AI Platform Engineering & DevOps schemas — the Sprint 17 wire contract.

Named `platform_engineering`, not `platform` — `app/schemas/platform.py`
already owns that name (Sprint 6/7: MCP servers, marketplace, API keys,
audit log).
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

PipelineStatus = Literal["Pending", "Running", "Succeeded", "Failed", "Cancelled"]
PipelineStage = Literal[
    "Checkout", "Build", "Test", "SecurityScan", "Package", "Containerize", "Deploy", "Approval"
]
DeploymentStrategy = Literal["Rolling", "BlueGreen", "Canary", "Recreate"]
DeploymentStatus = Literal["Pending", "Deploying", "Running", "Failed", "RolledBack"]
EnvironmentType = Literal["Development", "QA", "Staging", "Production"]
GitProvider = Literal["GitHub", "GitLab", "AzureDevOps", "Bitbucket", "Local"]
GitSyncStatus = Literal["Synced", "OutOfSync", "Unknown"]
ClusterHealth = Literal["Healthy", "Warning", "Critical"]
PlatformReportType = Literal["Executive", "Deployment", "Pipeline", "Cluster", "Release", "DORA"]


# ------------------------------------------------------------------- Dashboard
class PlatformEngineeringDashboardOut(BaseModel):
    platformHealthScore: float
    activeDeployments: int
    successfulPipelines: int
    failedPipelines: int
    healthyClusters: int
    releaseFrequency: int


# -------------------------------------------------------------------- Pipeline
class PipelineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    pipelineId: str
    name: str
    repository: str = ""
    branch: str = "main"
    stage: PipelineStage = "Checkout"
    status: PipelineStatus = "Pending"
    startedAt: datetime | None = None
    finishedAt: datetime | None = None
    durationSeconds: int = 0


class PipelineRequest(BaseModel):
    name: str = Field(default="", max_length=200)
    repository: str = ""
    branch: str = "main"


# --------------------------------------------------------------- Git Repository
class GitRepositoryOut(BaseModel):
    repositoryId: str
    provider: GitProvider
    name: str
    defaultBranch: str
    latestCommit: str
    syncStatus: GitSyncStatus


# ------------------------------------------------------------------- Deployment
class DeploymentOut(BaseModel):
    deploymentId: str
    application: str
    environment: EnvironmentType
    strategy: DeploymentStrategy
    status: DeploymentStatus
    version: str
    deployedBy: str
    deployedAt: datetime


# ------------------------------------------------------------- Kubernetes Cluster
class KubernetesClusterOut(BaseModel):
    clusterId: str
    name: str
    provider: str
    version: str
    nodeCount: int
    namespaceCount: int
    podCount: int
    gpuNodes: int
    cpuUtilization: float
    memoryUtilization: float
    health: ClusterHealth


# ---------------------------------------------------------------------- Report
class PlatformEngineeringReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    reportId: str
    title: str
    reportType: str
    generatedBy: str
    generatedAt: datetime
    summary: str


class PlatformEngineeringReportRequest(BaseModel):
    reportType: PlatformReportType = "Executive"


# ------------------------------------------------------------- API Responses
class PipelineResponse(BaseModel):
    pipelines: list[PipelineOut]


class GitRepositoryResponse(BaseModel):
    repositories: list[GitRepositoryOut]


class DeploymentResponse(BaseModel):
    deployments: list[DeploymentOut]


class KubernetesClusterResponse(BaseModel):
    clusters: list[KubernetesClusterOut]


class PlatformEngineeringReportResponse(BaseModel):
    reports: list[PlatformEngineeringReportOut]
