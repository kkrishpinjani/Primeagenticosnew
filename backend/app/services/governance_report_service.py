"""Governance reports (Sprint 12). `summary` is computed live from real
governance state at generation time — the same counts the dashboard shows —
not placeholder copy, so regenerating a report later reflects what actually
changed."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.governance import ComplianceControl, GovernancePolicy, GovernanceReport, ModelApproval, Risk
from app.services.audit_repository_service import audit_repository_service
from app.services.inventory_service import inventory_service

REPORT_TYPES = [
    "Executive Governance Summary",
    "Policy Compliance Report",
    "Risk Register Report",
    "Model Approval Report",
    "AI Inventory Report",
    "Audit Evidence Report",
    "Regulatory Compliance Report",
]


class GovernanceReportService:
    def list(self, db: Session) -> list[GovernanceReport]:
        return list(db.scalars(select(GovernanceReport).order_by(GovernanceReport.generated_at.desc())))

    def get(self, db: Session, report_id: str) -> GovernanceReport:
        row = db.scalar(select(GovernanceReport).where(GovernanceReport.report_id == report_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Report '{report_id}' was not found"
            )
        return row

    def generate(self, db: Session, report_type: str, generated_by: str = "system") -> GovernanceReport:
        if report_type not in REPORT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown report type '{report_type}'.",
            )

        published = db.scalar(
            select(func.count(GovernancePolicy.id)).where(GovernancePolicy.status == "Published")
        ) or 0
        open_risks = db.scalar(
            select(func.count(Risk.id)).where(Risk.status == "Open")
        ) or 0
        critical_risks = db.scalar(
            select(func.count(Risk.id)).where(Risk.severity == "Critical", Risk.status == "Open")
        ) or 0
        pending = db.scalar(
            select(func.count(ModelApproval.id)).where(ModelApproval.status == "Pending")
        ) or 0
        controls = list(db.scalars(select(ComplianceControl)))
        compliant = sum(1 for c in controls if c.status == "Compliant")
        score = round((compliant / len(controls)) * 100) if controls else 0
        evidence_count = len(audit_repository_service.evidence(db))
        asset_count = len(inventory_service.assets(db))

        summary = (
            f"{published} published polic{'y' if published == 1 else 'ies'}, "
            f"{open_risks} open risk(s) ({critical_risks} critical), "
            f"{pending} pending model approval(s), "
            f"{score}% compliance score across {len(controls)} control(s), "
            f"{evidence_count} audit evidence item(s), "
            f"{asset_count} AI asset(s) under governance."
        )

        report = GovernanceReport(
            report_id=public_id("report"),
            title=report_type,
            report_type=report_type,
            summary=summary,
            generated_by=generated_by,
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        return report


governance_report_service = GovernanceReportService()
