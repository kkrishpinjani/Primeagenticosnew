"""Enterprise Data Catalog CRUD (Sprint 15).

A catalog entry is genuinely user-registered content — a data steward
describing a real dataset, whether or not that dataset happens to live
inside this platform — same reasoning `policy_service` documents for
`GovernancePolicy`. `linkedKnowledgeBaseId` is optional and, when set to a
real `knowledge.KnowledgeBase.knowledge_base_id`, lets `quality_service`,
`lineage_service` and `embedding_service` derive real signal instead of a
metadata-only one.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.dataops import DataAsset


class CatalogService:
    def list(self, db: Session) -> list[DataAsset]:
        return list(db.scalars(select(DataAsset).order_by(DataAsset.created_at.desc())))

    def get(self, db: Session, asset_id: str) -> DataAsset:
        row = db.scalar(select(DataAsset).where(DataAsset.asset_id == asset_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Data asset '{asset_id}' was not found"
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> DataAsset:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A data asset needs a name."
            )
        asset = DataAsset(
            asset_id=public_id("dasset"),
            name=payload.name.strip(),
            description=payload.description,
            asset_type=payload.assetType or "Table",
            owner=payload.owner or created_by,
            source_system=payload.sourceSystem,
            classification=payload.classification or "Internal",
            tags=payload.tags or [],
            linked_knowledge_base_id=payload.linkedKnowledgeBaseId,
        )
        db.add(asset)
        db.commit()
        db.refresh(asset)
        return asset

    def update(self, db: Session, asset_id: str, payload) -> DataAsset:
        asset = self.get(db, asset_id)
        if (payload.name or "").strip():
            asset.name = payload.name.strip()
        asset.description = payload.description
        if payload.assetType:
            asset.asset_type = payload.assetType
        if payload.owner:
            asset.owner = payload.owner
        asset.source_system = payload.sourceSystem
        if payload.classification:
            asset.classification = payload.classification
        asset.tags = payload.tags or []
        asset.linked_knowledge_base_id = payload.linkedKnowledgeBaseId
        db.commit()
        db.refresh(asset)
        return asset

    def delete(self, db: Session, asset_id: str) -> None:
        asset = self.get(db, asset_id)
        db.delete(asset)
        db.commit()


catalog_service = CatalogService()
