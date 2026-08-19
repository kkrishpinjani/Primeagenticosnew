"""Security incident lifecycle CRUD (Sprint 14). Same shape as
`risk_service.py`, plus a real `resolved_at` timestamp set the moment an
incident's status reaches `Remediated` or `Closed`."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.security import SecurityIncident
from app.services.event_bus import event_bus

_RESOLVED_STATUSES = ("Remediated", "Closed")


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class IncidentService:
    def list(self, db: Session) -> list[SecurityIncident]:
        return list(db.scalars(select(SecurityIncident).order_by(SecurityIncident.detected_at.desc())))

    def get(self, db: Session, incident_id: str) -> SecurityIncident:
        row = db.scalar(select(SecurityIncident).where(SecurityIncident.incident_id == incident_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Incident '{incident_id}' was not found"
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> SecurityIncident:
        if not (payload.title or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="An incident needs a title."
            )
        incident_status = payload.status or "Detected"
        incident = SecurityIncident(
            incident_id=public_id("secinc"),
            title=payload.title.strip(),
            description=payload.description,
            severity=payload.severity or "Medium",
            category=payload.category or "Other",
            owner=payload.owner or created_by,
            source=payload.source or "Manual",
            source_ref=payload.sourceRef,
            status=incident_status,
            investigation_notes=payload.investigationNotes,
            remediation_plan=payload.remediationPlan,
            lessons_learned=payload.lessonsLearned,
            resolved_at=_utcnow() if incident_status in _RESOLVED_STATUSES else None,
        )
        db.add(incident)
        db.commit()
        db.refresh(incident)
        if incident.severity == "Critical":
            event_bus.publish(
                f"Critical security incident opened: '{incident.title}'",
                channel="platform",
                source="security",
                level="warning",
            )
        return incident

    def update(self, db: Session, incident_id: str, payload) -> SecurityIncident:
        incident = self.get(db, incident_id)
        was_resolved = incident.status in _RESOLVED_STATUSES

        if (payload.title or "").strip():
            incident.title = payload.title.strip()
        incident.description = payload.description
        if payload.severity:
            incident.severity = payload.severity
        if payload.category:
            incident.category = payload.category
        if payload.owner:
            incident.owner = payload.owner
        if payload.source:
            incident.source = payload.source
        incident.source_ref = payload.sourceRef
        if payload.status:
            incident.status = payload.status
        incident.investigation_notes = payload.investigationNotes
        incident.remediation_plan = payload.remediationPlan
        incident.lessons_learned = payload.lessonsLearned

        now_resolved = incident.status in _RESOLVED_STATUSES
        if now_resolved and not was_resolved:
            incident.resolved_at = _utcnow()
        elif not now_resolved:
            incident.resolved_at = None

        db.commit()
        db.refresh(incident)
        return incident

    def delete(self, db: Session, incident_id: str) -> None:
        incident = self.get(db, incident_id)
        db.delete(incident)
        db.commit()


incident_service = IncidentService()
