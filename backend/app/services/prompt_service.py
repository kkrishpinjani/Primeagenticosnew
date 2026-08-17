"""Prompt Versioning (Sprint 8).

A template is the named asset; its text lives in immutable, numbered versions
underneath it — the same split source control makes between a file's identity
and its history. `create_template` also seeds a first `1.0.0` version so a
freshly created template is never empty, since nothing in the Sprint 8 UI
collects prompt text at creation time (see `PromptVersioning.tsx`'s dialog).
"""

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.llmops import PromptTemplate, PromptVersion
from app.services.event_bus import event_bus

log = logging.getLogger(__name__)


class PromptService:
    def list_templates(self, db: Session) -> list[PromptTemplate]:
        return list(db.scalars(select(PromptTemplate).order_by(PromptTemplate.created_at.desc())))

    def get_template(self, db: Session, template_id: str) -> PromptTemplate:
        row = db.scalar(select(PromptTemplate).where(PromptTemplate.template_id == template_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Prompt template '{template_id}' was not found",
            )
        return row

    def create_template(self, db: Session, payload, created_by: str = "system") -> PromptTemplate:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A prompt template needs a name.",
            )
        template = PromptTemplate(
            template_id=public_id("prompt"),
            name=payload.name.strip(),
            description=payload.description,
            owner=payload.owner or created_by,
            tags=payload.tags,
        )
        db.add(template)
        db.flush()

        db.add(
            PromptVersion(
                version_id=public_id("pv"),
                template_id=template.template_id,
                version="1.0.0",
                prompt=f"# {template.name}\n\nDescribe the task for this prompt here.",
                approved=False,
                created_by=created_by,
            )
        )
        db.commit()
        db.refresh(template)
        event_bus.publish(
            f"Prompt template '{template.name}' created", channel="platform", source="llmops",
            meta={"templateId": template.template_id},
        )
        return template

    def list_versions(self, db: Session, template_id: str) -> list[PromptVersion]:
        self.get_template(db, template_id)
        return list(
            db.scalars(
                select(PromptVersion)
                .where(PromptVersion.template_id == template_id)
                .order_by(PromptVersion.created_at.desc())
            )
        )

    def create_version(self, db: Session, template_id: str, payload, created_by: str = "system") -> PromptVersion:
        self.get_template(db, template_id)
        version = PromptVersion(
            version_id=public_id("pv"),
            template_id=template_id,
            version=payload.version or "1.0.0",
            prompt=payload.prompt,
            approved=payload.approved,
            created_by=created_by,
        )
        db.add(version)
        db.commit()
        db.refresh(version)
        event_bus.publish(
            f"Prompt version '{version.version}' created for '{template_id}'",
            channel="platform", source="llmops",
        )
        return version

    def to_out(self, template: PromptTemplate) -> dict:
        return {
            "templateId": template.template_id,
            "name": template.name,
            "description": template.description,
            "owner": template.owner,
            "tags": template.tags or [],
        }

    def version_out(self, version: PromptVersion) -> dict:
        return {
            "versionId": version.version_id,
            "templateId": version.template_id,
            "version": version.version,
            "prompt": version.prompt,
            "approved": version.approved,
            "createdAt": version.created_at,
        }


prompt_service = PromptService()
