"""Business Semantic Layer CRUD (Sprint 15).

A semantic object (business entity, metric, dimension or relationship) is
genuinely user-authored content, same reasoning `policy_service` documents
for `GovernancePolicy` and `catalog_service` documents for `DataAsset`.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.dataops import SemanticObject


class SemanticService:
    def list(self, db: Session) -> list[SemanticObject]:
        return list(db.scalars(select(SemanticObject).order_by(SemanticObject.created_at.desc())))

    def get(self, db: Session, object_id: str) -> SemanticObject:
        row = db.scalar(select(SemanticObject).where(SemanticObject.object_id == object_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Semantic object '{object_id}' was not found"
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> SemanticObject:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A semantic object needs a name."
            )
        obj = SemanticObject(
            object_id=public_id("sobj"),
            name=payload.name.strip(),
            description=payload.description,
            object_type=payload.objectType or "Entity",
            owner=payload.owner or created_by,
        )
        db.add(obj)
        db.commit()
        db.refresh(obj)
        return obj

    def update(self, db: Session, object_id: str, payload) -> SemanticObject:
        obj = self.get(db, object_id)
        if (payload.name or "").strip():
            obj.name = payload.name.strip()
        obj.description = payload.description
        if payload.objectType:
            obj.object_type = payload.objectType
        if payload.owner:
            obj.owner = payload.owner
        db.commit()
        db.refresh(obj)
        return obj

    def delete(self, db: Session, object_id: str) -> None:
        obj = self.get(db, object_id)
        db.delete(obj)
        db.commit()


semantic_service = SemanticService()
