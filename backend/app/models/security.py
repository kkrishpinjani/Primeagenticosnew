"""AI Security Operations / AISecOps (Sprint 14).

`SecurityPolicy`, `SecurityIncident` and `SecurityReport` are genuine new
storage — a security policy, an incident case file and a generated report
are all real content a security operator authors or a real event triggers,
same reasoning `app/models/governance.py` documents for `GovernancePolicy`
and `Risk`.

Every threat, finding and posture signal Sprint 14 calls for is deliberately
**not** duplicated into its own table, because the real detector already
exists elsewhere in this platform:

* **Prompt injection / jailbreak / PII / secrets findings** are real
  `observability.SafetyEvent` / `observability.GuardrailViolation` rows —
  `guardrail_service`'s regex/keyword scanner already produces them (Sprint
  9/10). `prompt_security_service` reads them, it does not re-detect them.
* **General security events** (auth anomalies, brute force, threats) are
  real `admin.SecurityEvent` rows from Sprint 6's `security_monitor`.
* **Runtime threats** (failed/stuck runs, SLA breaches, and escalated
  guardrail violations) are real `runtime.RuntimeAlert` rows —
  `guardrail_service` already raises High/Critical findings into this same
  table via `runtime_service.raise_alert()`.
* **MCP / connector security posture** is derived live from real
  `platform.MCPServer`, `integration.Connector` and `integration.
  IntegrationHealth` rows.
* **Model & API security posture** is derived live from real
  `platform.ApiKey`, `llmops.ModelDeployment`, `llmops.AIModel`,
  `llmops.EvaluationRun` and `governance.ModelApproval` rows.

An `incident.source_ref` links back to whichever of those real rows (a
`SafetyEvent.event_id`, `SecurityEvent.event_id`, `GuardrailViolation.
violation_id` or `RuntimeAlert.alert_id`) actually triggered the case, so a
security incident is always traceable to a real finding rather than a
free-standing note.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class SecurityPolicy(Base):
    __tablename__ = "security_policies"

    id: Mapped[int] = mapped_column(primary_key=True)
    policy_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # Prompt Security | Model Security | MCP Security | Data Security |
    # Access Control | Runtime Security
    category: Mapped[str] = mapped_column(String(40), default="Prompt Security", index=True)
    # Monitor | Enforce | Block
    enforcement_mode: Mapped[str] = mapped_column(String(16), default="Monitor")
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    owner: Mapped[str] = mapped_column(String(160), default="")

    # Draft | Review | Approved | Published | Retired
    status: Mapped[str] = mapped_column(String(20), default="Draft", index=True)
    exceptions: Mapped[list] = mapped_column(JSON, default=list)
    # Real governance.ComplianceFramework names this policy maps to.
    compliance_mapping: Mapped[list] = mapped_column(JSON, default=list)

    effective_date: Mapped[str | None] = mapped_column(String(20), nullable=True)
    review_date: Mapped[str | None] = mapped_column(String(20), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class SecurityIncident(Base):
    __tablename__ = "security_incidents"

    id: Mapped[int] = mapped_column(primary_key=True)
    incident_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # Low | Medium | High | Critical
    severity: Mapped[str] = mapped_column(String(16), default="Medium", index=True)
    # Prompt Injection | Jailbreak | Data Leakage | Model Abuse | MCP Compromise
    # | Access Violation | Vulnerability | Other
    category: Mapped[str] = mapped_column(String(40), default="Other", index=True)
    owner: Mapped[str] = mapped_column(String(160), default="")

    # Free-text name of the real detector that raised this, or "Manual".
    source: Mapped[str] = mapped_column(String(80), default="Manual")
    # A real SafetyEvent/SecurityEvent/GuardrailViolation/RuntimeAlert id.
    source_ref: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)

    # Detected | Investigating | Contained | Remediated | Closed
    status: Mapped[str] = mapped_column(String(20), default="Detected", index=True)
    investigation_notes: Mapped[str] = mapped_column(Text, default="")
    remediation_plan: Mapped[str] = mapped_column(Text, default="")
    lessons_learned: Mapped[str] = mapped_column(Text, default="")

    detected_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class SecurityReport(Base):
    __tablename__ = "security_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    report_type: Mapped[str] = mapped_column(String(80), default="Executive Security Summary")
    summary: Mapped[str] = mapped_column(Text, default="")
    generated_by: Mapped[str] = mapped_column(String(160), default="system")
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
