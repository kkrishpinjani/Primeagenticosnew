"""Security reports (Sprint 14). `summary` is computed live from real
threat, incident and policy state at generation time — same discipline
`finops_report_service` and `governance_report_service` document."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.security import SecurityIncident, SecurityPolicy, SecurityReport
from app.services.prompt_security_service import prompt_security_service
from app.services.security_dashboard_service import security_dashboard_service

REPORT_TYPES = [
    "Executive Security Summary",
    "Threat Report",
    "Incident Report",
    "Prompt Attack Report",
    "Runtime Anomaly Report",
    "Compliance Security Report",
    "Monthly Security Posture Report",
]


class SecurityReportService:
    def list(self, db: Session) -> list[SecurityReport]:
        return list(db.scalars(select(SecurityReport).order_by(SecurityReport.generated_at.desc())))

    def get(self, db: Session, report_id: str) -> SecurityReport:
        row = db.scalar(select(SecurityReport).where(SecurityReport.report_id == report_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Report '{report_id}' was not found"
            )
        return row

    def generate(self, db: Session, report_type: str, generated_by: str = "system") -> SecurityReport:
        if report_type not in REPORT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown report type '{report_type}'.",
            )

        dashboard = security_dashboard_service.dashboard(db)
        risk = prompt_security_service.risk_score(db)
        incidents = list(db.scalars(select(SecurityIncident)))
        open_incidents = [i for i in incidents if i.status not in ("Remediated", "Closed")]
        policies = list(db.scalars(select(SecurityPolicy)))
        published = sum(1 for p in policies if p.status == "Published")

        summary = (
            f"Security score {dashboard['securityScore']}/100 with {dashboard['activeThreats']} active "
            f"threat(s) ({dashboard['criticalAlerts']} critical), {dashboard['blockedAttacks']} attack(s) "
            f"flagged by the guardrail scanner. Prompt risk score {risk['riskScore']}/100 across "
            f"{risk['injectionAttempts']} injection and {risk['jailbreakAttempts']} jailbreak attempt(s) "
            f"in the last 30 days. {len(open_incidents)} of {len(incidents)} incident(s) remain open, "
            f"{published} of {len(policies)} security polic(y/ies) published, "
            f"{dashboard['mcpServersMonitored']} MCP server(s) monitored."
        )

        report = SecurityReport(
            report_id=public_id("secrpt"),
            title=report_type,
            report_type=report_type,
            summary=summary,
            generated_by=generated_by,
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        return report


security_report_service = SecurityReportService()
