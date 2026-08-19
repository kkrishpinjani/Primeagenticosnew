"""Executive AI Security Dashboard (Sprint 14).

Every figure is aggregated live from real detector output — real
`GuardrailViolation` rows (Sprint 10), real `SecurityEvent` rows (Sprint 6),
real `RuntimeAlert` rows (Sprint 5) and real, manually-tracked
`SecurityIncident` rows. The overall score is a real weighted function of
those real, currently-open counts — nothing here is randomised.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.admin import SecurityEvent
from app.models.llmops import ModelDeployment
from app.models.observability import GuardrailViolation
from app.models.platform import MCPServer
from app.models.runtime import RuntimeAlert
from app.models.security import SecurityIncident, SecurityPolicy
from app.services.prompt_security_service import prompt_security_service
from app.services.runtime_service import runtime_service

_SEVERITY_WEIGHT = {"Critical": 25, "High": 12, "Medium": 5, "Low": 1, "Info": 0, "Warning": 5, "Error": 12}
_OPEN_INCIDENT_STATUSES = ("Detected", "Investigating", "Contained")


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _score_from(items, severity_attr: str) -> float:
    penalty = sum(_SEVERITY_WEIGHT.get(getattr(i, severity_attr), 0) for i in items)
    return max(0.0, 100.0 - penalty)


class SecurityDashboardService:
    def dashboard(self, db: Session) -> dict:
        runtime_service.evaluate_alerts(db)

        unresolved_violations = list(
            db.scalars(select(GuardrailViolation).where(GuardrailViolation.resolved.is_(False)))
        )
        open_events = list(
            db.scalars(select(SecurityEvent).where(SecurityEvent.acknowledged.is_(False)))
        )
        open_alerts = list(
            db.scalars(select(RuntimeAlert).where(RuntimeAlert.acknowledged.is_(False)))
        )
        open_incidents = list(
            db.scalars(select(SecurityIncident).where(SecurityIncident.status.in_(_OPEN_INCIDENT_STATUSES)))
        )

        prompt_risk = prompt_security_service.risk_score(db)["riskScore"]
        runtime_score = _score_from(open_alerts, "severity")
        event_score = _score_from(open_events, "severity")
        incident_score = _score_from(open_incidents, "severity")

        overall = round(
            prompt_risk * 0.35 + runtime_score * 0.25 + event_score * 0.20 + incident_score * 0.20, 1
        )

        active_threats = len(unresolved_violations) + len(open_events) + len(open_alerts) + len(open_incidents)
        critical_alerts = sum(
            1
            for group in (unresolved_violations, open_events, open_alerts, open_incidents)
            for item in group
            if getattr(item, "severity", None) == "Critical"
        )
        blocked_attacks = sum(
            1 for v in unresolved_violations if v.action_taken == "Flagged for review"
        )

        published_count = len(
            list(db.scalars(select(SecurityPolicy).where(SecurityPolicy.status == "Published")))
        )
        mcp_count = len(list(db.scalars(select(MCPServer))))

        deployments = list(db.scalars(select(ModelDeployment)))
        healthy_deployments = sum(1 for d in deployments if d.status == "Running")
        provider_health = round((healthy_deployments / len(deployments)) * 100, 1) if deployments else 100.0

        posture_trend = self._posture_trend(db)

        return {
            "securityScore": overall,
            "activeThreats": active_threats,
            "criticalAlerts": critical_alerts,
            "blockedAttacks": blocked_attacks,
            "openIncidents": len(open_incidents),
            "publishedPolicies": published_count,
            "mcpServersMonitored": mcp_count,
            "modelProviderHealthScore": provider_health,
            "postureTrend": posture_trend,
        }

    def _posture_trend(self, db: Session, days: int = 7) -> list[dict]:
        today = _utcnow().date()
        violations = list(db.scalars(select(GuardrailViolation.created_at)))
        events = list(db.scalars(select(SecurityEvent.created_at)))
        by_day: dict = {}
        for ts in [*violations, *events]:
            day = ts.date()
            by_day[day] = by_day.get(day, 0) + 1

        trend = []
        for offset in range(days - 1, -1, -1):
            day = today - timedelta(days=offset)
            count = by_day.get(day, 0)
            trend.append({"date": day.isoformat(), "score": max(0.0, 100.0 - count * 5)})
        return trend


security_dashboard_service = SecurityDashboardService()
