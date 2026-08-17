"""Prompt Library — collections (Sprint 9): reusable groupings of prompt ids
across teams. CRUD only; a collection is a list, not a computed view."""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.promptstudio import PromptCollection
from app.services.event_bus import event_bus

log = logging.getLogger(__name__)


class PromptLibraryService:
    def list(self, db: Session) -> list[PromptCollection]:
        return list(db.scalars(select(PromptCollection).order_by(PromptCollection.created_at.desc())))

    def get(self, db: Session, collection_id: str) -> PromptCollection:
        row = db.scalar(
            select(PromptCollection).where(PromptCollection.collection_id == collection_id)
        )
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Collection '{collection_id}' was not found",
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> PromptCollection:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A collection needs a name.",
            )
        collection = PromptCollection(
            collection_id=public_id("col"),
            name=payload.name.strip(),
            description=payload.description,
            prompts=payload.prompts,
            owner=created_by,
        )
        db.add(collection)
        db.commit()
        db.refresh(collection)
        event_bus.publish(
            f"Collection '{collection.name}' created", channel="platform", source="promptstudio"
        )
        return collection

    def delete(self, db: Session, collection_id: str) -> None:
        collection = self.get(db, collection_id)
        db.delete(collection)
        db.commit()

    def to_out(self, collection: PromptCollection) -> dict:
        return {
            "collectionId": collection.collection_id,
            "name": collection.name,
            "description": collection.description,
            "prompts": collection.prompts or [],
        }


prompt_library_service = PromptLibraryService()
