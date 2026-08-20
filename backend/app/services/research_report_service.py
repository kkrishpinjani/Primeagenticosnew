"""Research reports (Sprint 18). `summary` is computed live from real
experiment, run, trial, prompt-variant, dataset-version and A/B-test state
at generation time — same discipline as every other `*_report_service` in
this platform.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.research import ResearchReport
from app.services.ab_testing_service import ab_testing_service
from app.services.dataset_version_service import dataset_version_service
from app.services.hyperparameter_service import hyperparameter_service
from app.services.prompt_experiment_service import prompt_experiment_service
from app.services.research_dashboard_service import research_dashboard_service
from app.services.research_experiment_service import research_experiment_service
from app.services.research_run_service import research_run_service

REPORT_TYPES = ["Executive", "Experiment", "Prompt", "Hyperparameter", "Benchmark", "ABTest"]


class ResearchReportService:
    def list(self, db: Session) -> list[ResearchReport]:
        return list(db.scalars(select(ResearchReport).order_by(ResearchReport.generated_at.desc())))

    def get(self, db: Session, report_id: str) -> ResearchReport:
        row = db.scalar(select(ResearchReport).where(ResearchReport.report_id == report_id))
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Report '{report_id}' was not found")
        return row

    def generate(self, db: Session, report_type: str, generated_by: str = "system") -> ResearchReport:
        if report_type not in REPORT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Unknown report type '{report_type}'."
            )

        dashboard = research_dashboard_service.dashboard(db)
        experiments = research_experiment_service.list(db)
        runs = research_run_service.list(db)
        trials = hyperparameter_service.list(db)
        prompts = prompt_experiment_service.variants(db)
        datasets = dataset_version_service.versions(db)
        tests = ab_testing_service.list(db)

        best_prompt = max((p["score"] for p in prompts), default=0.0)

        summary = (
            f"{len(experiments)} experiment(s) ({dashboard['completedExperiments']} completed, "
            f"{dashboard['runningExperiments']} running), {len(runs)} run(s) with {dashboard['bestAccuracy']}% "
            f"best accuracy, {len(trials)} hyperparameter trial(s), {len(prompts)} prompt variant(s) "
            f"({best_prompt}% best score), {len(datasets)} dataset version(s) tracked, {len(tests)} A/B test(s) "
            f"({dashboard['activeABTests']} running). Overall success rate {dashboard['averageSuccessRate']}%."
        )

        report = ResearchReport(
            report_id=public_id("rsrpt"),
            title=f"{report_type} Research Report",
            report_type=report_type,
            summary=summary,
            generated_by=generated_by,
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        return report


research_report_service = ResearchReportService()
