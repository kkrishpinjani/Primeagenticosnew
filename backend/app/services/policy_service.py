"""AI policy CRUD (Sprint 12)."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.governance import GovernancePolicy
from app.services.event_bus import event_bus


class PolicyService:
    def list(self, db: Session) -> list[GovernancePolicy]:
        return list(db.scalars(select(GovernancePolicy).order_by(GovernancePolicy.created_at.desc())))

    def get(self, db: Session, policy_id: str) -> GovernancePolicy:
        row = db.scalar(select(GovernancePolicy).where(GovernancePolicy.policy_id == policy_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Policy '{policy_id}' was not found"
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> GovernancePolicy:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A policy needs a name."
            )
        policy = GovernancePolicy(
            policy_id=public_id("policy"),
            name=payload.name.strip(),
            description=payload.description,
            category=payload.category or "General",
            version=payload.version or "1.0.0",
            owner=payload.owner or created_by,
            status=payload.status or "Draft",
            effective_date=payload.effectiveDate,
            review_date=payload.reviewDate,
        )
        db.add(policy)
        db.commit()
        db.refresh(policy)
        event_bus.publish(f"Policy '{policy.name}' created", channel="platform", source="governance")
        return policy

    def update(self, db: Session, policy_id: str, payload) -> GovernancePolicy:
        policy = self.get(db, policy_id)
        if (payload.name or "").strip():
            policy.name = payload.name.strip()
        policy.description = payload.description
        if payload.category:
            policy.category = payload.category
        if payload.version:
            policy.version = payload.version
        if payload.owner:
            policy.owner = payload.owner
        if payload.status:
            policy.status = payload.status
        policy.effective_date = payload.effectiveDate
        policy.review_date = payload.reviewDate
        db.commit()
        db.refresh(policy)
        if policy.status == "Published":
            event_bus.publish(
                f"Policy '{policy.name}' published", channel="platform", source="governance"
            )
        return policy

    def delete(self, db: Session, policy_id: str) -> None:
        policy = self.get(db, policy_id)
        db.delete(policy)
        db.commit()


policy_service = PolicyService()
