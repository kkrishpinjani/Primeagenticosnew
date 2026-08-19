'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import dataOpsService from '@/services/dataops';

import type {
  DataAsset,
  DataLineage,
  DataOpsDashboard,
  DataOpsReport,
  DataOpsSearchResult,
  DataPipeline,
  DataQualityMetric,
  SemanticObject,
  VectorizationJob,
} from '@/types/dataops';

export interface UseDataOpsResult {
  dashboard: DataOpsDashboard | null;
  assets: DataAsset[];
  pipelines: DataPipeline[];
  qualityMetrics: DataQualityMetric[];
  lineage: DataLineage[];
  semanticObjects: SemanticObject[];
  vectorizationJobs: VectorizationJob[];
  reports: DataOpsReport[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;

  refresh(): Promise<void>;
  createAsset(asset: Partial<DataAsset>): Promise<void>;
  updateAsset(assetId: string, asset: Partial<DataAsset>): Promise<void>;
  deleteAsset(assetId: string): Promise<void>;
  createPipeline(pipeline: Partial<DataPipeline>): Promise<void>;
  updatePipeline(pipelineId: string, pipeline: Partial<DataPipeline>): Promise<void>;
  deletePipeline(pipelineId: string): Promise<void>;
  runPipeline(pipelineId: string): Promise<void>;
  createSemanticObject(object: Partial<SemanticObject>): Promise<void>;
  updateSemanticObject(objectId: string, object: Partial<SemanticObject>): Promise<void>;
  deleteSemanticObject(objectId: string): Promise<void>;
  runVectorization(jobId: string): Promise<void>;
  generateReport(reportType: string): Promise<void>;
  search(query: string): Promise<DataOpsSearchResult[]>;
}

export function useDataOps(): UseDataOpsResult {
  const [dashboard, setDashboard] = useState<DataOpsDashboard | null>(null);
  const [assets, setAssets] = useState<DataAsset[]>([]);
  const [pipelines, setPipelines] = useState<DataPipeline[]>([]);
  const [qualityMetrics, setQualityMetrics] = useState<DataQualityMetric[]>([]);
  const [lineage, setLineage] = useState<DataLineage[]>([]);
  const [semanticObjects, setSemanticObjects] = useState<SemanticObject[]>([]);
  const [vectorizationJobs, setVectorizationJobs] = useState<VectorizationJob[]>([]);
  const [reports, setReports] = useState<DataOpsReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the first load should blank the whole page — a mutation's own
  // post-write `refresh()` must not unmount every tab's local state. See the
  // identical fix in `useFinOps.ts` / `useGovernance.ts`.
  const loadedOnce = useRef(false);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setRefreshing(true);
      setError(null);

      const [dashboard, assets, pipelines, qualityMetrics, lineage, semanticObjects, vectorizationJobs, reports] =
        await Promise.all([
          dataOpsService.dashboard(),
          dataOpsService.assets(),
          dataOpsService.pipelines(),
          dataOpsService.qualityMetrics(),
          dataOpsService.lineage(),
          dataOpsService.semanticObjects(),
          dataOpsService.vectorizationJobs(),
          dataOpsService.reports(),
        ]);

      setDashboard(dashboard);
      setAssets(assets);
      setPipelines(pipelines);
      setQualityMetrics(qualityMetrics);
      setLineage(lineage);
      setSemanticObjects(semanticObjects);
      setVectorizationJobs(vectorizationJobs);
      setReports(reports);
    } catch (err) {
      console.error(err);
      setError('Unable to load DataOps information.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createAsset = useCallback(
    async (asset: Partial<DataAsset>) => {
      await dataOpsService.createAsset(asset);
      await refresh();
    },
    [refresh],
  );

  const updateAsset = useCallback(
    async (assetId: string, asset: Partial<DataAsset>) => {
      await dataOpsService.updateAsset(assetId, asset);
      await refresh();
    },
    [refresh],
  );

  const deleteAsset = useCallback(
    async (assetId: string) => {
      await dataOpsService.deleteAsset(assetId);
      await refresh();
    },
    [refresh],
  );

  const createPipeline = useCallback(
    async (pipeline: Partial<DataPipeline>) => {
      await dataOpsService.createPipeline(pipeline);
      await refresh();
    },
    [refresh],
  );

  const updatePipeline = useCallback(
    async (pipelineId: string, pipeline: Partial<DataPipeline>) => {
      await dataOpsService.updatePipeline(pipelineId, pipeline);
      await refresh();
    },
    [refresh],
  );

  const deletePipeline = useCallback(
    async (pipelineId: string) => {
      await dataOpsService.deletePipeline(pipelineId);
      await refresh();
    },
    [refresh],
  );

  const runPipeline = useCallback(
    async (pipelineId: string) => {
      await dataOpsService.runPipeline(pipelineId);
      await refresh();
    },
    [refresh],
  );

  const createSemanticObject = useCallback(
    async (object: Partial<SemanticObject>) => {
      await dataOpsService.createSemanticObject(object);
      await refresh();
    },
    [refresh],
  );

  const updateSemanticObject = useCallback(
    async (objectId: string, object: Partial<SemanticObject>) => {
      await dataOpsService.updateSemanticObject(objectId, object);
      await refresh();
    },
    [refresh],
  );

  const deleteSemanticObject = useCallback(
    async (objectId: string) => {
      await dataOpsService.deleteSemanticObject(objectId);
      await refresh();
    },
    [refresh],
  );

  const runVectorization = useCallback(
    async (jobId: string) => {
      await dataOpsService.runVectorization(jobId);
      await refresh();
    },
    [refresh],
  );

  const generateReport = useCallback(
    async (reportType: string) => {
      await dataOpsService.generateReport(reportType);
      await refresh();
    },
    [refresh],
  );

  const search = useCallback((query: string) => dataOpsService.search(query), []);

  return {
    dashboard,
    assets,
    pipelines,
    qualityMetrics,
    lineage,
    semanticObjects,
    vectorizationJobs,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    createAsset,
    updateAsset,
    deleteAsset,
    createPipeline,
    updatePipeline,
    deletePipeline,
    runPipeline,
    createSemanticObject,
    updateSemanticObject,
    deleteSemanticObject,
    runVectorization,
    generateReport,
    search,
  };
}
