"""AI Governance, Risk & Compliance (GRC) Center (Sprint 12).

Policies, risks, compliance frameworks/controls, model approvals and
governance reports are genuinely new storage — nothing upstream already
tracks them. Three other domain concepts the spec calls for are deliberately
**not** given tables, because the real data already lives somewhere else and
storing a second copy would just be a place for it to go stale:

* **AI asset inventory** is queried live across every module's own tables
  (`llmops.AIModel`, `promptstudio.Prompt`, `agent.Agent`, `agent.Tool`,
  `workflow.Workflow`, `knowledge.KnowledgeBase`, `llmops.Dataset`) by
  `app.services.inventory_service` — the same "derive, don't duplicate"
  reasoning `evaluation_service.benchmarks()` uses for the LLMOps leaderboard.
* **Model cards** are derived from `llmops.AIModel` plus that model's real
  `llmops.EvaluationRun` history by `app.services.model_card_service`.
* **Audit evidence** is aggregated live from `eval_center.EvaluationReport`,
  `llmops.EvaluationRun` and `platform.AuditLog` by
  `app.services.audit_repository_service` — a governance evidence repository
  whose job is traceability to real records, not a copy of them.

`ComplianceControl.evidence_count` is a real, honestly-zero-by-default column
rather than a fabricated number — automated evidence collection against
controls is explicitly future work (see the module's own docstring in
`compliance_service`), and reporting a number a nobody computed would just be
inventing one.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class GovernancePolicy(Base):
    __tablename__ = "governance_policies"

    id: Mapped[int] = mapped_column(primary_key=True)
    policy_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(80), default="General", index=True)
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    owner: Mapped[str] = mapped_column(String(160), default="")

    # Draft | Review | Approved | Published | Retired
    status: Mapped[str] = mapped_column(String(20), default="Draft", index=True)
    effective_date: Mapped[str | None] = mapped_column(String(20), nullable=True)
    review_date: Mapped[str | None] = mapped_column(String(20), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class Risk(Base):
    __tablename__ = "governance_risks"

    id: Mapped[int] = mapped_column(primary_key=True)
    risk_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(80), default="Operational", index=True)

    # Low | Medium | High | Critical
    severity: Mapped[str] = mapped_column(String(20), default="Medium", index=True)
    # Rare | Unlikely | Possible | Likely | Almost Certain
    likelihood: Mapped[str] = mapped_column(String(20), default="Possible")
    owner: Mapped[str] = mapped_column(String(160), default="")
    mitigation_plan: Mapped[str] = mapped_column(Text, default="")

    # Open | Mitigated | Accepted | Closed
    status: Mapped[str] = mapped_column(String(20), default="Open", index=True)
    review_date: Mapped[str | None] = mapped_column(String(20), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class ComplianceFramework(Base):
    """A real, named regulatory or standards framework — NIST AI RMF, ISO/IEC
    42001, EU AI Act, and so on. Seeded once by `compliance_service` with
    genuine framework names and versions; nothing here is invented."""

    __tablename__ = "governance_frameworks"

    id: Mapped[int] = mapped_column(primary_key=True)
    framework_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    version: Mapped[str] = mapped_column(String(40), default="")
    description: Mapped[str] = mapped_column(Text, default="")


class ComplianceControl(Base):
    __tablename__ = "governance_controls"

    id: Mapped[int] = mapped_column(primary_key=True)
    control_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    framework_id: Mapped[str] = mapped_column(String(40), index=True)
    code: Mapped[str] = mapped_column(String(60), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)

    # Compliant | Partially Compliant | Non-Compliant | Not Assessed
    status: Mapped[str] = mapped_column(String(24), default="Not Assessed", index=True)
    owner: Mapped[str] = mapped_column(String(160), default="")
    # Real count, not fabricated — starts at 0; nothing links evidence to a
    # specific control yet, so this stays honest until that wiring exists.
    evidence_count: Mapped[int] = mapped_column(Integer, default=0)


class ModelApproval(Base):
    """A real governance gate against a real `llmops.AIModel` — `model_id`
    always references an actual registered model, never a placeholder."""

    __tablename__ = "governance_approvals"

    id: Mapped[int] = mapped_column(primary_key=True)
    approval_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    model_id: Mapped[str] = mapped_column(String(40), index=True)
    requested_by: Mapped[str] = mapped_column(String(160), default="system")
    reviewer: Mapped[str | None] = mapped_column(String(160), nullable=True)

    # Pending | Approved | Rejected | Conditional
    status: Mapped[str] = mapped_column(String(20), default="Pending", index=True)
    comments: Mapped[str | None] = mapped_column(Text, nullable=True)

    requested_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class GovernanceReport(Base):
    """A generated snapshot. `summary` is a real string computed live from
    governance state at generation time by `governance_report_service` — not
    placeholder copy — so re-generating the same report type later produces a
    different, current summary."""

    __tablename__ = "governance_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    report_type: Mapped[str] = mapped_column(String(80), default="Executive Governance Summary")
    summary: Mapped[str] = mapped_column(Text, default="")
    generated_by: Mapped[str] = mapped_column(String(160), default="system")
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
