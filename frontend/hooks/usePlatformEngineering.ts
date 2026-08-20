'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import platformEngineeringService from '@/services/platformEngineering';

import type {
  Deployment,
  GitRepository,
  KubernetesCluster,
  Pipeline,
  PlatformEngineeringDashboard,
  PlatformReport,
} from '@/types/platformEngineering';

export interface UsePlatformEngineeringResult {
  dashboard: PlatformEngineeringDashboard | null;
  pipelines: Pipeline[];
  repositories: GitRepository[];
  deployments: Deployment[];
  clusters: KubernetesCluster[];
  reports: PlatformReport[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;

  refresh(): Promise<void>;
  createPipeline(pipeline: Partial<Pipeline>): Promise<void>;
  updatePipeline(pipelineId: string, pipeline: Partial<Pipeline>): Promise<void>;
  deletePipeline(pipelineId: string): Promise<void>;
  runPipeline(pipelineId: string): Promise<void>;
  cancelPipeline(pipelineId: string): Promise<void>;
  syncRepository(repositoryId: string): Promise<void>;
  deploy(deploymentId: string): Promise<void>;
  rollback(deploymentId: string): Promise<void>;
  refreshCluster(clusterId: string): Promise<void>;
  generateReport(reportType: string): Promise<void>;
}

export function usePlatformEngineering(): UsePlatformEngineeringResult {
  const [dashboard, setDashboard] = useState<PlatformEngineeringDashboard | null>(null);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [repositories, setRepositories] = useState<GitRepository[]>([]);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [clusters, setClusters] = useState<KubernetesCluster[]>([]);
  const [reports, setReports] = useState<PlatformReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the first load should blank the whole page — a mutation's own
  // post-write `refresh()` must not unmount every tab's local state. See
  // the identical fix in `useFinOps.ts` / `useSecurity.ts`.
  const loadedOnce = useRef(false);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setRefreshing(true);
      setError(null);

      const [dashboard, pipelines, repositories, deployments, clusters, reports] = await Promise.all([
        platformEngineeringService.dashboard(),
        platformEngineeringService.pipelines(),
        platformEngineeringService.repositories(),
        platformEngineeringService.deployments(),
        platformEngineeringService.clusters(),
        platformEngineeringService.reports(),
      ]);

      setDashboard(dashboard);
      setPipelines(pipelines);
      setRepositories(repositories);
      setDeployments(deployments);
      setClusters(clusters);
      setReports(reports);
    } catch (err) {
      console.error(err);
      setError('Unable to load platform engineering data.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createPipeline = useCallback(
    async (pipeline: Partial<Pipeline>) => {
      await platformEngineeringService.createPipeline(pipeline);
      await refresh();
    },
    [refresh],
  );

  const updatePipeline = useCallback(
    async (pipelineId: string, pipeline: Partial<Pipeline>) => {
      await platformEngineeringService.updatePipeline(pipelineId, pipeline);
      await refresh();
    },
    [refresh],
  );

  const deletePipeline = useCallback(
    async (pipelineId: string) => {
      await platformEngineeringService.deletePipeline(pipelineId);
      await refresh();
    },
    [refresh],
  );

  const runPipeline = useCallback(
    async (pipelineId: string) => {
      await platformEngineeringService.runPipeline(pipelineId);
      await refresh();
    },
    [refresh],
  );

  const cancelPipeline = useCallback(
    async (pipelineId: string) => {
      await platformEngineeringService.cancelPipeline(pipelineId);
      await refresh();
    },
    [refresh],
  );

  const syncRepository = useCallback(
    async (repositoryId: string) => {
      await platformEngineeringService.syncRepository(repositoryId);
      await refresh();
    },
    [refresh],
  );

  const deploy = useCallback(
    async (deploymentId: string) => {
      await platformEngineeringService.deploy(deploymentId);
      await refresh();
    },
    [refresh],
  );

  const rollback = useCallback(
    async (deploymentId: string) => {
      await platformEngineeringService.rollback(deploymentId);
      await refresh();
    },
    [refresh],
  );

  const refreshCluster = useCallback(
    async (clusterId: string) => {
      await platformEngineeringService.refreshCluster(clusterId);
      await refresh();
    },
    [refresh],
  );

  const generateReport = useCallback(
    async (reportType: string) => {
      await platformEngineeringService.generateReport(reportType);
      await refresh();
    },
    [refresh],
  );

  return {
    dashboard,
    pipelines,
    repositories,
    deployments,
    clusters,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    createPipeline,
    updatePipeline,
    deletePipeline,
    runPipeline,
    cancelPipeline,
    syncRepository,
    deploy,
    rollback,
    refreshCluster,
    generateReport,
  };
}
