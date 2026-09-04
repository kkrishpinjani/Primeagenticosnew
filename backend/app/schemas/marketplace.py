"""Enterprise AI Marketplace & Asset Hub schemas — the Sprint 19 wire
contract. Named `marketplace`, not `marketplace_hub`, because no other
schema module claims the name — the SQLAlchemy collision that forced `Hub`-
prefixed model classes (see `app/models/marketplace_hub.py`) does not apply
to schemas, which are per-module already.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

AssetType = Literal[
    "Agent",
    "Prompt",
    "Workflow",
    "Model",
    "Dataset",
    "KnowledgePack",
    "Connector",
    "EvaluationSuite",
    "Policy",
    "UITemplate",
]
AssetStatus = Literal["Draft", "Review", "Certified", "Published", "Deprecated", "Archived"]
AssetVisibility = Literal["Private", "Team", "Organization", "Public"]
CertificationStatus = Literal["Pending", "Approved", "Rejected"]
CollectionType = Literal["Team", "Department", "Industry", "StarterKit", "SolutionBundle"]
ReportType = Literal["Executive", "Marketplace", "Downloads", "Adoption", "Publisher", "Governance"]


# ------------------------------------------------------------------ Dashboard
class MarketplaceDashboardOut(BaseModel):
    totalAssets: int
    publishedAssets: int
    certifiedAssets: int
    activePublishers: int
    totalDownloads: int
    averageRating: float


# --------------------------------------------------------------------- Asset
class MarketplaceAssetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    assetId: str
    name: str
    description: str = ""
    assetType: AssetType = "Agent"
    status: AssetStatus = "Draft"
    visibility: AssetVisibility = "Organization"
    publisher: str = ""
    currentVersion: str = "1.0.0"
    license: str = ""
    documentation: str = ""
    sourceModule: str | None = None
    sourceId: str | None = None
    rating: float = 0.0
    ratingsCount: int = 0
    downloads: int = 0
    tags: list[str] = Field(default_factory=list)
    createdAt: datetime
    updatedAt: datetime


class AssetPublishRequest(BaseModel):
    name: str = Field(default="", max_length=200)
    description: str = ""
    documentation: str = ""
    assetType: AssetType = "Agent"
    visibility: AssetVisibility = "Organization"
    publisher: str = ""
    currentVersion: str = "1.0.0"
    license: str = ""
    tags: list[str] = Field(default_factory=list)
    sourceModule: str | None = None
    sourceId: str | None = None


class AssetUpdateRequest(BaseModel):
    name: str | None = None
    description: str | None = None
    documentation: str | None = None
    status: AssetStatus | None = None
    visibility: AssetVisibility | None = None
    publisher: str | None = None
    currentVersion: str | None = None
    releaseNotes: str = ""
    license: str | None = None
    tags: list[str] | None = None


# -------------------------------------------------------------------- Version
class AssetVersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    versionId: str
    assetId: str
    version: str
    releaseNotes: str = ""
    checksum: str = ""
    publishedAt: datetime


# ---------------------------------------------------------------- Certification
class AssetCertificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    certificationId: str
    assetId: str
    reviewer: str = ""
    status: CertificationStatus = "Pending"
    comments: str = ""
    reviewedAt: datetime | None = None


class AssetCertifyRequest(BaseModel):
    comments: str = ""


# --------------------------------------------------------------------- Rating
class AssetRatingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    ratingId: str
    assetId: str
    reviewer: str = ""
    stars: int = 5
    review: str = ""
    createdAt: datetime


class AssetRatingRequest(BaseModel):
    stars: int = Field(default=5, ge=1, le=5)
    review: str = ""


# ----------------------------------------------------------------- Collection
class AssetCollectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    collectionId: str
    name: str
    description: str = ""
    type: CollectionType = "Team"
    owner: str = ""
    assetCount: int = 0


# --------------------------------------------------------------------- Report
class MarketplaceReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    reportId: str
    title: str
    reportType: str
    generatedBy: str
    generatedAt: datetime
    summary: str


class MarketplaceReportRequest(BaseModel):
    reportType: ReportType = "Executive"


# ------------------------------------------------------------------- Response
class MarketplaceAssetResponse(BaseModel):
    assets: list[MarketplaceAssetOut]


class AssetVersionResponse(BaseModel):
    versions: list[AssetVersionOut]


class AssetCertificationResponse(BaseModel):
    certifications: list[AssetCertificationOut]


class AssetRatingResponse(BaseModel):
    ratings: list[AssetRatingOut]


class AssetCollectionResponse(BaseModel):
    collections: list[AssetCollectionOut]


class MarketplaceReportResponse(BaseModel):
    reports: list[MarketplaceReportOut]


class MarketplaceSearchResponse(BaseModel):
    assets: list[MarketplaceAssetOut]
    collections: list[AssetCollectionOut]
