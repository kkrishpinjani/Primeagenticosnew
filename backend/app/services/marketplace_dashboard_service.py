"""Executive Enterprise AI Marketplace dashboard (Sprint 19). Every figure is
computed live from real `HubAsset`/`HubInstallation` rows — nothing here is
seeded or fabricated at read time."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.services.asset_service import asset_service


class MarketplaceDashboardService:
    def dashboard(self, db: Session) -> dict:
        assets = asset_service.list(db)

        published = sum(1 for a in assets if a.status == "Published")
        certified = sum(1 for a in assets if a.status == "Certified")
        publishers = {a.publisher for a in assets if a.publisher}
        total_downloads = sum(a.downloads for a in assets)

        rated = [a for a in assets if a.ratings_count > 0]
        average_rating = round(sum(a.rating for a in rated) / len(rated), 2) if rated else 0.0

        return {
            "totalAssets": len(assets),
            "publishedAssets": published,
            "certifiedAssets": certified,
            "activePublishers": len(publishers),
            "totalDownloads": total_downloads,
            "averageRating": average_rating,
        }


marketplace_dashboard_service = MarketplaceDashboardService()
