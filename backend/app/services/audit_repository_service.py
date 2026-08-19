"""Audit evidence repository (Sprint 12) — aggregated live from the real
records already produced elsewhere in the platform, never copied into a table
of its own: LLMOps evaluation runs (Sprint 8), evaluation reports (Sprint 11)
and the platform audit log (Sprint 6). See `app/models/governance.py`'s
module docstring for why evidence isn't its own table.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.eval_center import EvaluationReport, EvalRun
from app.models.llmops import EvaluationRun
from app.models.platform import AuditLog


class AuditRepositoryService:
    def evidence(self, db: Session) -> list[dict]:
        items: list[dict] = []

        for run in db.scalars(select(EvaluationRun).order_by(EvaluationRun.completed_at.desc())):
            items.append(
                {
                    "evidenceId": f"ev_{run.evaluation_id}",
                    "title": f"LLMOps evaluation — {run.benchmark} ({round(run.accuracy, 1)}% accuracy)",
                    "category": "Evaluation Reports",
                    "source": "LLMOps & AI Model Lifecycle",
                    "linkedAssetId": run.model_id,
                    "createdAt": run.completed_at,
                }
            )

        eval_runs_by_id = {r.run_id: r for r in db.scalars(select(EvalRun))}
        for report in db.scalars(select(EvaluationReport).order_by(EvaluationReport.generated_at.desc())):
            linked_run = eval_runs_by_id.get(report.evaluation_run_id)
            items.append(
                {
                    "evidenceId": f"ev_{report.report_id}",
                    "title": f"Evaluation report — {linked_run.name if linked_run else report.evaluation_run_id}",
                    "category": "Evaluation Reports",
                    "source": "AI Evaluation & Benchmarking",
                    "linkedAssetId": None,
                    "createdAt": report.generated_at,
                }
            )

        for log in db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(100)):
            items.append(
                {
                    "evidenceId": f"ev_{log.event_id}",
                    "title": f"{log.action} — {log.target or log.resource}",
                    "category": "Audit Logs",
                    "source": "Administration & Security",
                    "linkedAssetId": log.resource_id or None,
                    "createdAt": log.created_at,
                }
            )

        items.sort(key=lambda item: item["createdAt"], reverse=True)
        return items


audit_repository_service = AuditRepositoryService()
