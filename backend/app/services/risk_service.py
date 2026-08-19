"""AI risk register CRUD (Sprint 12)."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.governance import Risk
from app.services.event_bus import event_bus


class RiskService:
    def list(self, db: Session) -> list[Risk]:
        return list(db.scalars(select(Risk).order_by(Risk.created_at.desc())))

    def get(self, db: Session, risk_id: str) -> Risk:
        row = db.scalar(select(Risk).where(Risk.risk_id == risk_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Risk '{risk_id}' was not found"
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> Risk:
        if not (payload.title or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A risk needs a title."
            )
        risk = Risk(
            risk_id=public_id("risk"),
            title=payload.title.strip(),
            description=payload.description,
            category=payload.category or "Operational",
            severity=payload.severity or "Medium",
            likelihood=payload.likelihood or "Possible",
            owner=payload.owner or created_by,
            mitigation_plan=payload.mitigationPlan,
            status=payload.status or "Open",
            review_date=payload.reviewDate,
        )
        db.add(risk)
        db.commit()
        db.refresh(risk)
        if risk.severity == "Critical":
            event_bus.publish(
                f"Critical risk registered: '{risk.title}'",
                channel="platform",
                source="governance",
                level="warning",
            )
        return risk

    def update(self, db: Session, risk_id: str, payload) -> Risk:
        risk = self.get(db, risk_id)
        if (payload.title or "").strip():
            risk.title = payload.title.strip()
        risk.description = payload.description
        if payload.category:
            risk.category = payload.category
        if payload.severity:
            risk.severity = payload.severity
        if payload.likelihood:
            risk.likelihood = payload.likelihood
        if payload.owner:
            risk.owner = payload.owner
        risk.mitigation_plan = payload.mitigationPlan
        if payload.status:
            risk.status = payload.status
        risk.review_date = payload.reviewDate
        db.commit()
        db.refresh(risk)
        return risk

    def delete(self, db: Session, risk_id: str) -> None:
        risk = self.get(db, risk_id)
        db.delete(risk)
        db.commit()


risk_service = RiskService()
