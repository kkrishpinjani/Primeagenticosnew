"""Marketplace asset discovery — search, category and compatibility
filtering (Sprint 19). Thin filtering layer over `asset_service.list`; kept
separate because the catalog's query shape (search text, type, status,
visibility, tag) is a browsing concern distinct from `asset_service`'s CRUD.
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.marketplace_hub import HubAsset
from app.services.asset_service import asset_service


class AssetCatalogService:
    def search(
        self,
        db: Session,
        *,
        q: str | None = None,
        asset_type: str | None = None,
        status: str | None = None,
        visibility: str | None = None,
        tag: str | None = None,
    ) -> list[HubAsset]:
        assets = asset_service.list(db)

        if asset_type and asset_type != "All":
            assets = [a for a in assets if a.asset_type == asset_type]
        if status and status != "All":
            assets = [a for a in assets if a.status == status]
        if visibility and visibility != "All":
            assets = [a for a in assets if a.visibility == visibility]
        if tag:
            assets = [a for a in assets if tag in (a.tags or [])]
        if q:
            needle = q.strip().lower()
            assets = [
                a
                for a in assets
                if needle in a.name.lower()
                or needle in (a.description or "").lower()
                or any(needle in t.lower() for t in (a.tags or []))
            ]
        return assets

    def counts_by_type(self, db: Session) -> dict[str, int]:
        counts: dict[str, int] = {}
        for asset in asset_service.list(db):
            counts[asset.asset_type] = counts.get(asset.asset_type, 0) + 1
        return counts


asset_catalog_service = AssetCatalogService()
