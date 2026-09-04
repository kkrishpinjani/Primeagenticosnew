/**
 * Enterprise AI Marketplace & Asset Hub domain models (Sprint 19).
 *
 * Named `marketplace`, not `marketplaceHub` — no other frontend module
 * claims the name (the existing `/marketplace` page reads `Listing`/
 * `ListingKind` from `types/platform.ts` instead). Mirrors
 * `backend/app/schemas/marketplace.py` field for field.
 */

export type AssetType =
  | 'Agent'
  | 'Prompt'
  | 'Workflow'
  | 'Model'
  | 'Dataset'
  | 'KnowledgePack'
  | 'Connector'
  | 'EvaluationSuite'
  | 'Policy'
  | 'UITemplate';

export type AssetStatus = 'Draft' | 'Review' | 'Certified' | 'Published' | 'Deprecated' | 'Archived';

export type AssetVisibility = 'Private' | 'Team' | 'Organization' | 'Public';

export type CertificationStatus = 'Pending' | 'Approved' | 'Rejected';

export type CollectionType = 'Team' | 'Department' | 'Industry' | 'StarterKit' | 'SolutionBundle';

export type MarketplaceReportType = 'Executive' | 'Marketplace' | 'Downloads' | 'Adoption' | 'Publisher' | 'Governance';

/* ============================================================== Dashboard */

export interface MarketplaceDashboard {
  totalAssets: number;
  publishedAssets: number;
  certifiedAssets: number;
  activePublishers: number;
  totalDownloads: number;
  averageRating: number;
}

/* ================================================================== Asset */

export interface MarketplaceAsset {
  assetId: string;
  name: string;
  description: string;
  assetType: AssetType;
  status: AssetStatus;
  visibility: AssetVisibility;
  publisher: string;
  currentVersion: string;
  license: string;
  documentation: string;
  sourceModule: string | null;
  sourceId: string | null;
  rating: number;
  ratingsCount: number;
  downloads: number;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

/* ========================================================== Asset Version */

export interface AssetVersion {
  versionId: string;
  assetId: string;
  version: string;
  releaseNotes: string;
  checksum: string;
  publishedAt: string;
}

/* ========================================================== Certification */

export interface AssetCertification {
  certificationId: string;
  assetId: string;
  reviewer: string;
  status: CertificationStatus;
  comments: string;
  reviewedAt: string | null;
}

/* ================================================================= Rating */

export interface AssetRating {
  ratingId: string;
  assetId: string;
  reviewer: string;
  stars: number;
  review: string;
  createdAt: string;
}

/* ============================================================== Collection */

export interface AssetCollection {
  collectionId: string;
  name: string;
  description: string;
  type: CollectionType;
  owner: string;
  assetCount: number;
}

/* ================================================================== Report */

export interface MarketplaceReport {
  reportId: string;
  title: string;
  reportType: string;
  generatedBy: string;
  generatedAt: string;
  summary: string;
}

/* =============================================================== Responses */

export interface MarketplaceAssetResponse {
  assets: MarketplaceAsset[];
}

export interface AssetVersionResponse {
  versions: AssetVersion[];
}

export interface AssetCertificationResponse {
  certifications: AssetCertification[];
}

export interface AssetRatingResponse {
  ratings: AssetRating[];
}

export interface AssetCollectionResponse {
  collections: AssetCollection[];
}

export interface MarketplaceReportResponse {
  reports: MarketplaceReport[];
}

export interface MarketplaceSearchResponse {
  assets: MarketplaceAsset[];
  collections: AssetCollection[];
}

export interface MarketplaceReportExport {
  report: MarketplaceReport;
  dashboard: MarketplaceDashboard;
}

/* ============================================================ Filter State */

export interface AssetCatalogFilters {
  q: string;
  assetType: AssetType | 'All';
  status: AssetStatus | 'All';
}
