'use client';

/**
 * Enterprise AI Marketplace & Asset Hub API layer (Sprint 19).
 *
 * Named `marketplace`, not `marketplaceHub` — `services/platformApi.ts`
 * already exports a `marketplaceApi` object for the pre-existing Sprint 1/7
 * install-a-real-object marketplace at `/marketplace` (bare) and
 * `/marketplace/publish`; this is a distinct file/import path so there is no
 * collision, and every route this service calls lives under a longer,
 * non-overlapping `/marketplace/*` sub-path. Same class-with-singleton shape
 * as `services/research.ts`.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  AssetCertification,
  AssetCertificationResponse,
  AssetCollection,
  AssetCollectionResponse,
  AssetRating,
  AssetRatingResponse,
  AssetVersion,
  AssetVersionResponse,
  MarketplaceAsset,
  MarketplaceAssetResponse,
  MarketplaceDashboard,
  MarketplaceReport,
  MarketplaceReportExport,
  MarketplaceReportResponse,
  MarketplaceSearchResponse,
} from '@/types/marketplace';

class MarketplaceService {
  /* ========================================================== Dashboard */

  async dashboard(): Promise<MarketplaceDashboard> {
    return get<MarketplaceDashboard>('/marketplace/dashboard');
  }

  /* ============================================================== Assets */

  async assets(params?: { q?: string; assetType?: string; status?: string; visibility?: string; tag?: string }): Promise<MarketplaceAsset[]> {
    return (await get<MarketplaceAssetResponse>('/marketplace/assets', params)).assets;
  }

  async asset(assetId: string): Promise<MarketplaceAsset> {
    return get<MarketplaceAsset>(`/marketplace/assets/${assetId}`);
  }

  async publishAsset(payload: Partial<MarketplaceAsset>): Promise<MarketplaceAsset> {
    return post<MarketplaceAsset>('/marketplace/assets', payload);
  }

  async updateAsset(assetId: string, payload: Partial<MarketplaceAsset> & { releaseNotes?: string }): Promise<MarketplaceAsset> {
    return put<MarketplaceAsset>(`/marketplace/assets/${assetId}`, payload);
  }

  async deleteAsset(assetId: string): Promise<void> {
    await remove(`/marketplace/assets/${assetId}`);
  }

  async installAsset(assetId: string): Promise<MarketplaceAsset> {
    return post<MarketplaceAsset>(`/marketplace/assets/${assetId}/install`, {});
  }

  async certifyAsset(assetId: string, comments = ''): Promise<AssetCertification> {
    return post<AssetCertification>(`/marketplace/assets/${assetId}/certify`, { comments });
  }

  /* ============================================================= Versions */

  async versions(assetId: string): Promise<AssetVersion[]> {
    return (await get<AssetVersionResponse>(`/marketplace/assets/${assetId}/versions`)).versions;
  }

  /* ========================================================= Certifications */

  async certifications(assetId: string): Promise<AssetCertification[]> {
    return (await get<AssetCertificationResponse>(`/marketplace/assets/${assetId}/certifications`)).certifications;
  }

  /* =============================================================== Ratings */

  async ratings(assetId: string): Promise<AssetRating[]> {
    return (await get<AssetRatingResponse>(`/marketplace/assets/${assetId}/ratings`)).ratings;
  }

  async addRating(assetId: string, payload: { stars: number; review?: string }): Promise<AssetRating> {
    return post<AssetRating>(`/marketplace/assets/${assetId}/ratings`, payload);
  }

  /* ============================================================ Collections */

  async collections(): Promise<AssetCollection[]> {
    return (await get<AssetCollectionResponse>('/marketplace/collections')).collections;
  }

  /* ================================================================ Reports */

  async reports(): Promise<MarketplaceReport[]> {
    return (await get<MarketplaceReportResponse>('/marketplace/reports')).reports;
  }

  async report(reportId: string): Promise<MarketplaceReport> {
    return get<MarketplaceReport>(`/marketplace/reports/${reportId}`);
  }

  async generateReport(reportType: string): Promise<MarketplaceReport> {
    return post<MarketplaceReport>('/marketplace/reports', { reportType });
  }

  async exportReport(reportId: string): Promise<MarketplaceReportExport> {
    return get<MarketplaceReportExport>(`/marketplace/reports/${reportId}/export`);
  }

  /* ================================================================= Search */

  async search(query: string): Promise<MarketplaceSearchResponse> {
    return get<MarketplaceSearchResponse>('/marketplace/search', { q: query });
  }
}

const marketplaceService = new MarketplaceService();

export default marketplaceService;
