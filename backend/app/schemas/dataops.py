"""AI DataOps & Enterprise Data Platform schemas — the Sprint 15 wire contract.

Mirrors `frontend/types/dataops.ts` field for field, same convention as
`app/schemas/finops.py` / `app/schemas/governance.py`.
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

DataAssetType = Literal[
    "Table", "View", "File", "Document", "API", "Stream", "VectorIndex", "KnowledgeBase"
]
PipelineStatus = Literal["Draft", "Running", "Succeeded", "Failed", "Paused"]
PipelineType = Literal["ETL", "ELT", "Streaming", "Batch", "Vectorization"]
DataQualityStatus = Literal["Excellent", "Good", "Warning", "Critical"]
LineageNodeType = Literal["Source", "Transformation", "Target"]
EmbeddingStatus = Literal["Pending", "Running", "Completed", "Failed"]
SemanticObjectType = Literal["Entity", "Metric", "Dimension", "Relationship"]
DataClassification = Literal["Public", "Internal", "Confidential", "Restricted"]


# ---------------------------------------------------------------- Data Asset
class DataAssetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    assetId: str
    name: str
    description: str = ""
    assetType: DataAssetType = "Table"
    owner: str = ""
    sourceSystem: str = ""
    classification: DataClassification = "Internal"
    tags: list[str] = Field(default_factory=list)
    linkedKnowledgeBaseId: str | None = None
    createdAt: datetime
    updatedAt: datetime


class DataAssetRequest(BaseModel):
    name: str = Field(default="", max_length=200)
    description: str = ""
    assetType: DataAssetType = "Table"
    owner: str = ""
    sourceSystem: str = ""
    classification: DataClassification = "Internal"
    tags: list[str] = Field(default_factory=list)
    linkedKnowledgeBaseId: str | None = None


# ------------------------------------------------------------------ Pipeline
class DataPipelineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    pipelineId: str
    name: str
    type: PipelineType = "ETL"
    owner: str = ""
    status: PipelineStatus = "Draft"
    schedule: str = ""
    source: str = ""
    destination: str = ""
    lastRun: datetime | None = None
    nextRun: datetime | None = None
    runCount: int = 0


class DataPipelineRequest(BaseModel):
    name: str = Field(default="", max_length=200)
    type: PipelineType = "ETL"
    owner: str = ""
    status: PipelineStatus = "Draft"
    schedule: str = ""
    source: str = ""
    destination: str = ""


# --------------------------------------------------------------- Data Quality
class DataQualityMetricOut(BaseModel):
    metricId: str
    assetId: str
    completeness: float
    accuracy: float
    consistency: float
    freshness: float
    validity: float
    duplicateRate: float
    overallScore: float
    status: DataQualityStatus


# ------------------------------------------------------------------- Lineage
class DataLineageNodeOut(BaseModel):
    nodeId: str
    name: str
    nodeType: LineageNodeType


class DataLineageEdgeOut(BaseModel):
    fromNodeId: str
    toNodeId: str


class DataLineageOut(BaseModel):
    lineageId: str
    assetId: str
    nodes: list[DataLineageNodeOut]
    edges: list[DataLineageEdgeOut]


# ------------------------------------------------------------------ Semantic
class SemanticObjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    objectId: str
    name: str
    description: str = ""
    objectType: SemanticObjectType = "Entity"
    owner: str = ""


class SemanticObjectRequest(BaseModel):
    name: str = Field(default="", max_length=200)
    description: str = ""
    objectType: SemanticObjectType = "Entity"
    owner: str = ""


# -------------------------------------------------------------- Vectorization
class VectorizationJobOut(BaseModel):
    jobId: str
    assetId: str
    embeddingModel: str
    vectorStore: str
    chunkCount: int
    embeddingCount: int
    status: EmbeddingStatus
    startedAt: datetime | None = None
    completedAt: datetime | None = None


# ---------------------------------------------------------------- Dashboard
class DataOpsDashboardOut(BaseModel):
    totalAssets: int
    pipelines: int
    runningPipelines: int
    qualityScore: float
    semanticObjects: int
    vectorIndexes: int


# ------------------------------------------------------------------- Report
class DataOpsReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    reportId: str
    title: str
    reportType: str
    generatedBy: str
    generatedAt: datetime
    summary: str


class DataOpsReportRequest(BaseModel):
    reportType: str = "Executive DataOps Report"


# ------------------------------------------------------------- API responses
class DataAssetResponse(BaseModel):
    assets: list[DataAssetOut]


class PipelineResponse(BaseModel):
    pipelines: list[DataPipelineOut]


class QualityResponse(BaseModel):
    metrics: list[DataQualityMetricOut]


class LineageResponse(BaseModel):
    lineage: list[DataLineageOut]


class SemanticResponse(BaseModel):
    semanticObjects: list[SemanticObjectOut]


class VectorizationResponse(BaseModel):
    jobs: list[VectorizationJobOut]


class DataOpsReportResponse(BaseModel):
    reports: list[DataOpsReportOut]


class SearchResultOut(BaseModel):
    kind: Literal["Asset", "Pipeline", "Semantic"]
    id: str
    title: str
    detail: str = ""


class SearchResponse(BaseModel):
    results: list[SearchResultOut]
