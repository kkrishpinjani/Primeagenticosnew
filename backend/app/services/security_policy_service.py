"""AI security policy CRUD (Sprint 14). Same shape as `policy_service.py`."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.security import SecurityPolicy
from app.services.event_bus import event_bus


class SecurityPolicyService:
    def list(self, db: Session) -> list[SecurityPolicy]:
        return list(db.scalars(select(SecurityPolicy).order_by(SecurityPolicy.created_at.desc())))

    def get(self, db: Session, policy_id: str) -> SecurityPolicy:
        row = db.scalar(select(SecurityPolicy).where(SecurityPolicy.policy_id == policy_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Security policy '{policy_id}' was not found"
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> SecurityPolicy:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A security policy needs a name."
            )
        policy = SecurityPolicy(
            policy_id=public_id("secpol"),
            name=payload.name.strip(),
            description=payload.description,
            category=payload.category or "Prompt Security",
            enforcement_mode=payload.enforcementMode or "Monitor",
            version=payload.version or "1.0.0",
            owner=payload.owner or created_by,
            status=payload.status or "Draft",
            exceptions=payload.exceptions or [],
            compliance_mapping=payload.complianceMapping or [],
            effective_date=payload.effectiveDate,
            review_date=payload.reviewDate,
        )
        db.add(policy)
        db.commit()
        db.refresh(policy)
        event_bus.publish(
            f"Security policy '{policy.name}' created", channel="platform", source="security"
        )
        return policy

    def update(self, db: Session, policy_id: str, payload) -> SecurityPolicy:
        policy = self.get(db, policy_id)
        if (payload.name or "").strip():
            policy.name = payload.name.strip()
        policy.description = payload.description
        if payload.category:
            policy.category = payload.category
        if payload.enforcementMode:
            policy.enforcement_mode = payload.enforcementMode
        if payload.version:
            policy.version = payload.version
        if payload.owner:
            policy.owner = payload.owner
        if payload.status:
            policy.status = payload.status
        policy.exceptions = payload.exceptions or []
        policy.compliance_mapping = payload.complianceMapping or []
        policy.effective_date = payload.effectiveDate
        policy.review_date = payload.reviewDate
        db.commit()
        db.refresh(policy)
        if policy.status == "Published":
            event_bus.publish(
                f"Security policy '{policy.name}' published", channel="platform", source="security"
            )
        return policy

    def delete(self, db: Session, policy_id: str) -> None:
        policy = self.get(db, policy_id)
        db.delete(policy)
        db.commit()


security_policy_service = SecurityPolicyService()
