"""Curated marketplace collections — team, department, industry, starter-kit
and solution-bundle bundles of assets (Sprint 19)."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.marketplace_hub import HubCollection, HubCollectionItem


class CollectionService:
    def list(self, db: Session) -> list[HubCollection]:
        return list(db.scalars(select(HubCollection).order_by(HubCollection.created_at.desc())))

    def get(self, db: Session, collection_id: str) -> HubCollection:
        row = db.scalar(select(HubCollection).where(HubCollection.collection_id == collection_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Collection '{collection_id}' was not found"
            )
        return row

    def asset_count(self, db: Session, collection_id: str) -> int:
        return (
            db.scalar(
                select(func.count())
                .select_from(HubCollectionItem)
                .where(HubCollectionItem.collection_id == collection_id)
            )
            or 0
        )

    def asset_ids(self, db: Session, collection_id: str) -> list[str]:
        return list(
            db.scalars(select(HubCollectionItem.asset_id).where(HubCollectionItem.collection_id == collection_id))
        )

    def to_out(self, db: Session, collection: HubCollection) -> dict:
        return {
            "collectionId": collection.collection_id,
            "name": collection.name,
            "description": collection.description,
            "type": collection.type,
            "owner": collection.owner,
            "assetCount": self.asset_count(db, collection.collection_id),
        }


collection_service = CollectionService()
