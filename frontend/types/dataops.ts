/**
 * AI DataOps & Enterprise Data Platform domain models (Sprint 15).
 *
 * Mirrors `backend/app/schemas/dataops.py` field for field. `DataQualityMetric`,
 * `DataLineage` and `VectorizationJob` are read-only — the backend derives them
 * live from real catalog/pipeline rows and real Sprint-4 knowledge base state
 * rather than storing a second copy, so there is no create/update/delete for
 * any of the three here.
 */

export type DataAssetType =
  | 'Table'
  | 'View'
  | 'File'
  | 'Document'
  | 'API'
  | 'Stream'
  | 'VectorIndex'
  | 'KnowledgeBase';

export type PipelineStatus = 'Draft' | 'Running' | 'Succeeded' | 'Failed' | 'Paused';

export type PipelineType = 'ETL' | 'ELT' | 'Streaming' | 'Batch' | 'Vectorization';

export type DataQualityStatus = 'Excellent' | 'Good' | 'Warning' | 'Critical';

export type LineageNodeType = 'Source' | 'Transformation' | 'Target';

export type EmbeddingStatus = 'Pending' | 'Running' | 'Completed' | 'Failed';

export type SemanticObjectType = 'Entity' | 'Metric' | 'Dimension' | 'Relationship';

export type DataClassification = 'Public' | 'Internal' | 'Confidential' | 'Restricted';

/* ================================================================ Data Asset */

export interface DataAsset {
  assetId: string;
  name: string;
  description: string;
  assetType: DataAssetType;
  owner: string;
  sourceSystem: string;
  classification: DataClassification;
  tags: string[];
  linkedKnowledgeBaseId?: string | null;
  createdAt: string;
  updatedAt: string;
}

/* ================================================================== Pipeline */

export interface DataPipeline {
  pipelineId: string;
  name: string;
  type: PipelineType;
  owner: string;
  status: PipelineStatus;
  schedule: string;
  source: string;
  destination: string;
  lastRun?: string | null;
  nextRun?: string | null;
  runCount: number;
}

/* =============================================================== Data Quality */

export interface DataQualityMetric {
  metricId: string;
  assetId: string;
  completeness: number;
  accuracy: number;
  consistency: number;
  freshness: number;
  validity: number;
  duplicateRate: number;
  overallScore: number;
  status: DataQualityStatus;
}

/* ==================================================================== Lineage */

export interface DataLineageNode {
  nodeId: string;
  name: string;
  nodeType: LineageNodeType;
}

export interface DataLineageEdge {
  fromNodeId: string;
  toNodeId: string;
}

export interface DataLineage {
  lineageId: string;
  assetId: string;
  nodes: DataLineageNode[];
  edges: DataLineageEdge[];
}

/* =============================================================== Semantic Layer */

export interface SemanticObject {
  objectId: string;
  name: string;
  description: string;
  objectType: SemanticObjectType;
  owner: string;
}

/* =============================================================== Vectorization */

export interface VectorizationJob {
  jobId: string;
  assetId: string;
  embeddingModel: string;
  vectorStore: string;
  chunkCount: number;
  embeddingCount: number;
  status: EmbeddingStatus;
  startedAt?: string | null;
  completedAt?: string | null;
}

/* =============================================================== Dashboard */

export interface DataOpsDashboard {
  totalAssets: number;
  pipelines: number;
  runningPipelines: number;
  qualityScore: number;
  semanticObjects: number;
  vectorIndexes: number;
}

/* ================================================================== Report */

export interface DataOpsReport {
  reportId: string;
  title: string;
  reportType: string;
  generatedBy: string;
  generatedAt: string;
  summary: string;
}

/* ============================================================== Search */

export interface DataOpsSearchResult {
  kind: 'Asset' | 'Pipeline' | 'Semantic';
  id: string;
  title: string;
  detail: string;
}

/* ============================================================== API responses */

export interface DataAssetResponse {
  assets: DataAsset[];
}

export interface PipelineResponse {
  pipelines: DataPipeline[];
}

export interface QualityResponse {
  metrics: DataQualityMetric[];
}

export interface LineageResponse {
  lineage: DataLineage[];
}

export interface SemanticResponse {
  semanticObjects: SemanticObject[];
}

export interface VectorizationResponse {
  jobs: VectorizationJob[];
}

export interface DataOpsReportResponse {
  reports: DataOpsReport[];
}

export interface DataOpsSearchResponse {
  results: DataOpsSearchResult[];
}
