"""AI Platform Engineering & DevOps (Sprint 17).

Named `platform_engineering`, not `platform` — `app/models/platform.py`
already owns that name for MCP servers, the marketplace, API keys and the
audit log (Sprint 6/7).

Only `PlatformPipeline` and `PlatformEngineeringReport` are genuinely new
storage — a pipeline definition is real, user-authored content (same
reasoning `app/services/pipeline_service.py` documents for DataOps
pipelines), and a report is a real generated snapshot. Nothing else in this
module gets a table:

* **GitRepository** is derived live from this actual codebase's real git
  state (`git rev-parse`, `git status --porcelain`, ...) by `gitops_service`
  — a real repository, not a simulated one.
* **Deployment** is derived live from real `llmops.ModelDeployment` rows —
  the platform's one real, already-implemented deployment system — by
  `platform_deployment_service`. `deploy()`/`rollback()` forward to that
  same real service rather than pretending a second deployment system
  exists.
* **KubernetesCluster** is derived live from real `llmops.GPUResource`
  inventory and a real Ollama reachability check by `kubernetes_service` —
  there is no Kubernetes API behind this console, so it is reported as the
  local runtime it actually is, not dressed up as a multi-node cluster.

No CI runner is wired up either — `PlatformPipeline.run()` is honest about
that: it records a real status transition and computes real elapsed-time
progress from `started_at`, rather than inventing build logs or stage
output nobody produced.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class PlatformPipeline(Base):
    __tablename__ = "platform_pipelines"

    id: Mapped[int] = mapped_column(primary_key=True)
    pipeline_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    repository: Mapped[str] = mapped_column(String(200), default="")
    branch: Mapped[str] = mapped_column(String(120), default="main")

    # Checkout | Build | Test | SecurityScan | Package | Containerize | Deploy | Approval
    stage: Mapped[str] = mapped_column(String(20), default="Checkout")
    # Pending | Running | Succeeded | Failed | Cancelled
    status: Mapped[str] = mapped_column(String(20), default="Pending", index=True)

    started_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class PlatformEngineeringReport(Base):
    __tablename__ = "platform_engineering_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    report_type: Mapped[str] = mapped_column(String(40), default="Executive")
    summary: Mapped[str] = mapped_column(Text, default="")
    generated_by: Mapped[str] = mapped_column(String(160), default="system")
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
