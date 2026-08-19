"""AI Observability & Reliability Center: safety findings.

Traces, spans and sessions are not stored here — they are projected from
`WorkflowRun`, `TraceSpan` and `AgentRun`, which already record every real
execution (see `app/services/observability_service.py`). Re-deriving a second
copy of that history would risk it disagreeing with the run it describes.

What genuinely does not exist yet is AI-safety telemetry: nothing today
inspects a run's input/output for PII, secrets, prompt injection or jailbreak
attempts. These two tables hold what `guardrail_service`'s scanner finds —
real findings against real run content, not synthesised numbers.

  SafetyEvent         one detection (a category, a severity, the run it came from)
  GuardrailViolation  a SafetyEvent promoted to "needs a decision" (Medium+),
                       carrying the action taken and whether it is resolved
"""

from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class SafetyEvent(Base):
    __tablename__ = "safety_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    # The run this was found in — an AgentRun.run_id or WorkflowRun.run_id.
    # Not a foreign key: a finding should outlive the run it was detected in,
    # the same reasoning `RuntimeLog`/`TraceSpan` key off `run_id` by choice.
    run_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)

    # PII Exposure | Sensitive Content | Prompt Injection | Jailbreak Attempt |
    # Toxicity | Policy Violation
    category: Mapped[str] = mapped_column(String(60), default="Policy Violation", index=True)
    # Low | Medium | High | Critical
    severity: Mapped[str] = mapped_column(String(16), default="Low", index=True)
    message: Mapped[str] = mapped_column(Text, default="")

    # De-dupes a repeated finding on the same run/category so re-scanning is
    # idempotent rather than piling up identical rows.
    fingerprint: Mapped[str] = mapped_column(String(160), default="", index=True)

    detected_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class GuardrailViolation(Base):
    __tablename__ = "guardrail_violations"

    id: Mapped[int] = mapped_column(primary_key=True)
    violation_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    run_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)

    rule: Mapped[str] = mapped_column(String(120), default="")
    severity: Mapped[str] = mapped_column(String(16), default="Medium", index=True)
    action_taken: Mapped[str] = mapped_column(String(160), default="Flagged for review")

    resolved: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    resolved_by: Mapped[str | None] = mapped_column(String(160), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    fingerprint: Mapped[str] = mapped_column(String(160), default="", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
