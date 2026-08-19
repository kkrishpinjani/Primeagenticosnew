"""AI FinOps & Cost Intelligence (Sprint 13).

Only `Budget` and `FinOpsReport` are genuinely new storage — a budget is a
real spending target a person sets, and a report is a real generated
snapshot, so both need to persist. Every other Sprint 13 concept is derived
live, never duplicated into its own table, following the same reasoning
`app/models/governance.py` documents for its own derived concepts:

* **TokenUsage / ModelCost** come from real per-request rows already
  recorded elsewhere — `promptstudio.PromptExecution`, `promptstudio.PromptChainRun`
  and `llmops.EvaluationRun` — aggregated live by `token_usage_service` and
  `model_cost_service`.
* **AgentCost** comes from real `agent.AgentRun` rows, aggregated live by
  `agent_cost_service`.
* **InfrastructureUsage** comes from real `llmops.GPUResource` rows — see
  `infrastructure_service.costs()`.
* **ChargebackRecord** groups those same real execution rows by each
  model's real `owner` field (the closest real proxy this platform has for
  a business unit) — see `chargeback_service`.
* **OptimizationRecommendation / CapacityForecast** are computed live from
  real usage patterns and real historical averages — see `optimization_service`
  and `forecast_service`'s own module docstrings for exactly how, and what
  they honestly *don't* claim to know.

Every locally-hosted Ollama model has a real, genuine cost of $0.00 — there
is no metered bill behind it. That is reported as an honest zero throughout
this module, not omitted or replaced with an invented figure.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Budget(Base):
    __tablename__ = "finops_budgets"

    id: Mapped[int] = mapped_column(primary_key=True)
    budget_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    owner: Mapped[str] = mapped_column(String(160), default="")
    # Daily | Weekly | Monthly | Quarterly | Yearly
    period: Mapped[str] = mapped_column(String(20), default="Monthly")
    allocated_amount: Mapped[float] = mapped_column(Float, default=0.0)
    # Real spend attributed to this budget's owner, refreshed on every read
    # by `budget_service` from the same live cost aggregation everything
    # else in this module uses — never a number someone typed in by hand.
    spent_amount: Mapped[float] = mapped_column(Float, default=0.0)
    alert_threshold_percent: Mapped[int] = mapped_column(Integer, default=80)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class FinOpsReport(Base):
    __tablename__ = "finops_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    report_type: Mapped[str] = mapped_column(String(80), default="Executive AI Spend Report")
    summary: Mapped[str] = mapped_column(Text, default="")
    generated_by: Mapped[str] = mapped_column(String(160), default="system")
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
