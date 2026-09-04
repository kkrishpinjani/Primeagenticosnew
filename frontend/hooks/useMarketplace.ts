'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import marketplaceService from '@/services/marketplace';

import type {
  AssetCertification,
  AssetCollection,
  AssetRating,
  AssetVersion,
  MarketplaceAsset,
  MarketplaceDashboard,
  MarketplaceReport,
  MarketplaceReportExport,
} from '@/types/marketplace';

export interface UseMarketplaceResult {
  dashboard: MarketplaceDashboard | null;
  assets: MarketplaceAsset[];
  collections: AssetCollection[];
  reports: MarketplaceReport[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;

  refresh(): Promise<void>;
  publishAsset(asset: Partial<MarketplaceAsset>): Promise<void>;
  updateAsset(assetId: string, asset: Partial<MarketplaceAsset> & { releaseNotes?: string }): Promise<void>;
  deleteAsset(assetId: string): Promise<void>;
  installAsset(assetId: string): Promise<void>;
  certifyAsset(assetId: string, comments?: string): Promise<void>;
  versions(assetId: string): Promise<AssetVersion[]>;
  certifications(assetId: string): Promise<AssetCertification[]>;
  ratings(assetId: string): Promise<AssetRating[]>;
  addRating(assetId: string, rating: { stars: number; review?: string }): Promise<void>;
  generateReport(reportType: string): Promise<void>;
  exportReport(reportId: string): Promise<MarketplaceReportExport>;
  search(query: string): ReturnType<typeof marketplaceService.search>;
}

export function useMarketplace(): UseMarketplaceResult {
  const [dashboard, setDashboard] = useState<MarketplaceDashboard | null>(null);
  const [assets, setAssets] = useState<MarketplaceAsset[]>([]);
  const [collections, setCollections] = useState<AssetCollection[]>([]);
  const [reports, setReports] = useState<MarketplaceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the first load should blank the whole page — a mutation's own
  // post-write `refresh()` must not unmount every tab's local state. Same
  // fix as `useResearch.ts` / `usePlatformEngineering.ts`.
  const loadedOnce = useRef(false);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setRefreshing(true);
      setError(null);

      const [dashboardData, assetsData, collectionsData, reportsData] = await Promise.all([
        marketplaceService.dashboard(),
        marketplaceService.assets(),
        marketplaceService.collections(),
        marketplaceService.reports(),
      ]);

      setDashboard(dashboardData);
      setAssets(assetsData);
      setCollections(collectionsData);
      setReports(reportsData);
    } catch (err) {
      console.error(err);
      setError('Unable to load the marketplace.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const publishAsset = useCallback(
    async (asset: Partial<MarketplaceAsset>) => {
      await marketplaceService.publishAsset(asset);
      await refresh();
    },
    [refresh],
  );

  const updateAsset = useCallback(
    async (assetId: string, asset: Partial<MarketplaceAsset> & { releaseNotes?: string }) => {
      await marketplaceService.updateAsset(assetId, asset);
      await refresh();
    },
    [refresh],
  );

  const deleteAsset = useCallback(
    async (assetId: string) => {
      await marketplaceService.deleteAsset(assetId);
      await refresh();
    },
    [refresh],
  );

  const installAsset = useCallback(
    async (assetId: string) => {
      await marketplaceService.installAsset(assetId);
      await refresh();
    },
    [refresh],
  );

  const certifyAsset = useCallback(
    async (assetId: string, comments = '') => {
      await marketplaceService.certifyAsset(assetId, comments);
      await refresh();
    },
    [refresh],
  );

  const versions = useCallback((assetId: string) => marketplaceService.versions(assetId), []);

  const certifications = useCallback((assetId: string) => marketplaceService.certifications(assetId), []);

  const ratings = useCallback((assetId: string) => marketplaceService.ratings(assetId), []);

  const addRating = useCallback(
    async (assetId: string, rating: { stars: number; review?: string }) => {
      await marketplaceService.addRating(assetId, rating);
      await refresh();
    },
    [refresh],
  );

  const generateReport = useCallback(
    async (reportType: string) => {
      await marketplaceService.generateReport(reportType);
      await refresh();
    },
    [refresh],
  );

  const exportReport = useCallback((reportId: string) => marketplaceService.exportReport(reportId), []);

  const search = useCallback((query: string) => marketplaceService.search(query), []);

  return {
    dashboard,
    assets,
    collections,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    publishAsset,
    updateAsset,
    deleteAsset,
    installAsset,
    certifyAsset,
    versions,
    certifications,
    ratings,
    addRating,
    generateReport,
    exportReport,
    search,
  };
}
