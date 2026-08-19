'use client';

/**
 * AI DataOps & Enterprise Data Platform API layer (Sprint 15).
 *
 * Same class-with-singleton shape as `services/finops.ts`, built on the
 * shared `services/api` helpers.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  DataAsset,
  DataAssetResponse,
  DataLineage,
  DataOpsDashboard,
  DataOpsReport,
  DataOpsReportResponse,
  DataOpsSearchResponse,
  DataOpsSearchResult,
  DataPipeline,
  DataQualityMetric,
  LineageResponse,
  PipelineResponse,
  QualityResponse,
  SemanticObject,
  SemanticResponse,
  VectorizationJob,
  VectorizationResponse,
} from '@/types/dataops';

class DataOpsService {
  /* ========================================================== Dashboard */

  async dashboard(): Promise<DataOpsDashboard> {
    return get<DataOpsDashboard>('/dataops/dashboard');
  }

  /* ======================================================= Data Catalog */

  async assets(): Promise<DataAsset[]> {
    return (await get<DataAssetResponse>('/dataops/assets')).assets;
  }

  async createAsset(asset: Partial<DataAsset>): Promise<DataAsset> {
    return post<DataAsset>('/dataops/assets', asset);
  }

  async updateAsset(assetId: string, asset: Partial<DataAsset>): Promise<DataAsset> {
    return put<DataAsset>(`/dataops/assets/${assetId}`, asset);
  }

  async deleteAsset(assetId: string): Promise<void> {
    await remove<void>(`/dataops/assets/${assetId}`);
  }

  /* =========================================================== Pipelines */

  async pipelines(): Promise<DataPipeline[]> {
    return (await get<PipelineResponse>('/dataops/pipelines')).pipelines;
  }

  async createPipeline(pipeline: Partial<DataPipeline>): Promise<DataPipeline> {
    return post<DataPipeline>('/dataops/pipelines', pipeline);
  }

  async updatePipeline(pipelineId: string, pipeline: Partial<DataPipeline>): Promise<DataPipeline> {
    return put<DataPipeline>(`/dataops/pipelines/${pipelineId}`, pipeline);
  }

  async deletePipeline(pipelineId: string): Promise<void> {
    await remove<void>(`/dataops/pipelines/${pipelineId}`);
  }

  async runPipeline(pipelineId: string): Promise<DataPipeline> {
    return post<DataPipeline>(`/dataops/pipelines/${pipelineId}/run`, {});
  }

  /* ========================================================= Data Quality */

  async qualityMetrics(): Promise<DataQualityMetric[]> {
    return (await get<QualityResponse>('/dataops/quality')).metrics;
  }

  /* ============================================================= Lineage */

  async lineage(): Promise<DataLineage[]> {
    return (await get<LineageResponse>('/dataops/lineage')).lineage;
  }

  /* ======================================================== Semantic Layer */

  async semanticObjects(): Promise<SemanticObject[]> {
    return (await get<SemanticResponse>('/dataops/semantic')).semanticObjects;
  }

  async createSemanticObject(object: Partial<SemanticObject>): Promise<SemanticObject> {
    return post<SemanticObject>('/dataops/semantic', object);
  }

  async updateSemanticObject(objectId: string, object: Partial<SemanticObject>): Promise<SemanticObject> {
    return put<SemanticObject>(`/dataops/semantic/${objectId}`, object);
  }

  async deleteSemanticObject(objectId: string): Promise<void> {
    await remove<void>(`/dataops/semantic/${objectId}`);
  }

  /* ========================================================= Vectorization */

  async vectorizationJobs(): Promise<VectorizationJob[]> {
    return (await get<VectorizationResponse>('/dataops/vectorization')).jobs;
  }

  async runVectorization(jobId: string): Promise<VectorizationJob> {
    return post<VectorizationJob>(`/dataops/vectorization/${jobId}/run`, {});
  }

  /* ================================================================ Reports */

  async reports(): Promise<DataOpsReport[]> {
    return (await get<DataOpsReportResponse>('/dataops/reports')).reports;
  }

  async report(reportId: string): Promise<DataOpsReport> {
    return get<DataOpsReport>(`/dataops/reports/${reportId}`);
  }

  async generateReport(reportType: string): Promise<DataOpsReport> {
    return post<DataOpsReport>('/dataops/reports', { reportType });
  }

  async exportReport(reportId: string): Promise<DataOpsReport> {
    return get<DataOpsReport>(`/dataops/reports/${reportId}/export`);
  }

  /* ================================================================== Search */

  async search(query: string): Promise<DataOpsSearchResult[]> {
    return (await get<DataOpsSearchResponse>('/dataops/search', { q: query })).results;
  }
}

const dataOpsService = new DataOpsService();

export default dataOpsService;
