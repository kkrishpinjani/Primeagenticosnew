"""Prompt Editor (Sprint 9): CRUD for prompts under active authoring, plus
duplicate/archive/export/import — the lifecycle actions the brief's own UI
names in its backend-mapping table even though its sample component left
their buttons unwired. Real here: each one does the thing its name says."""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.promptstudio import Prompt
from app.services.event_bus import event_bus

log = logging.getLogger(__name__)


class PromptEditorService:
    def list(self, db: Session) -> list[Prompt]:
        return list(db.scalars(select(Prompt).order_by(Prompt.updated_at.desc())))

    def get(self, db: Session, prompt_id: str) -> Prompt:
        row = db.scalar(select(Prompt).where(Prompt.prompt_id == prompt_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Prompt '{prompt_id}' was not found"
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> Prompt:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A prompt needs a name."
            )
        prompt = Prompt(
            prompt_id=public_id("prompt"),
            name=payload.name.strip(),
            description=payload.description,
            category=payload.category,
            role=payload.role,
            content=payload.content,
            status=payload.status,
            version=payload.version or "1.0.0",
            owner=payload.owner or created_by,
            tags=payload.tags,
        )
        db.add(prompt)
        db.commit()
        db.refresh(prompt)
        event_bus.publish(
            f"Prompt '{prompt.name}' created", channel="platform", source="promptstudio",
            meta={"promptId": prompt.prompt_id},
        )
        return prompt

    def update(self, db: Session, prompt_id: str, payload) -> Prompt:
        prompt = self.get(db, prompt_id)
        if (payload.name or "").strip():
            prompt.name = payload.name.strip()
        prompt.description = payload.description
        prompt.category = payload.category
        prompt.role = payload.role
        prompt.content = payload.content
        prompt.status = payload.status
        if payload.version:
            prompt.version = payload.version
        if payload.owner:
            prompt.owner = payload.owner
        prompt.tags = payload.tags
        db.commit()
        db.refresh(prompt)
        return prompt

    def delete(self, db: Session, prompt_id: str) -> None:
        prompt = self.get(db, prompt_id)
        db.delete(prompt)
        db.commit()
        event_bus.publish(
            f"Prompt '{prompt.name}' deleted", channel="platform",
            level="warning", source="promptstudio",
        )

    def duplicate(self, db: Session, prompt_id: str, created_by: str = "system") -> Prompt:
        original = self.get(db, prompt_id)
        copy = Prompt(
            prompt_id=public_id("prompt"),
            name=f"{original.name} (copy)",
            description=original.description,
            category=original.category,
            role=original.role,
            content=original.content,
            status="Draft",
            version="1.0.0",
            owner=created_by or original.owner,
            tags=list(original.tags or []),
        )
        db.add(copy)
        db.commit()
        db.refresh(copy)
        return copy

    def archive(self, db: Session, prompt_id: str) -> Prompt:
        prompt = self.get(db, prompt_id)
        prompt.status = "Archived"
        db.commit()
        db.refresh(prompt)
        event_bus.publish(
            f"Prompt '{prompt.name}' archived", channel="platform",
            level="warning", source="promptstudio",
        )
        return prompt

    def export(self, db: Session, prompt_id: str) -> dict:
        return self.to_out(self.get(db, prompt_id))

    def import_prompt(self, db: Session, payload: dict, created_by: str = "system") -> Prompt:
        name = str((payload or {}).get("name") or "").strip()
        if not name:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Imported prompt data needs a 'name' field.",
            )
        prompt = Prompt(
            prompt_id=public_id("prompt"),
            name=name,
            description=payload.get("description", ""),
            category=payload.get("category") or "General",
            role=payload.get("role") or "System",
            content=payload.get("content", ""),
            status="Draft",
            version=payload.get("version") or "1.0.0",
            owner=created_by,
            tags=payload.get("tags") or [],
        )
        db.add(prompt)
        db.commit()
        db.refresh(prompt)
        return prompt

    def to_out(self, prompt: Prompt) -> dict:
        return {
            "promptId": prompt.prompt_id,
            "name": prompt.name,
            "description": prompt.description,
            "category": prompt.category,
            "role": prompt.role,
            "content": prompt.content,
            "status": prompt.status,
            "version": prompt.version,
            "owner": prompt.owner,
            "tags": prompt.tags or [],
            "createdAt": prompt.created_at,
            "updatedAt": prompt.updated_at,
        }


prompt_editor_service = PromptEditorService()
