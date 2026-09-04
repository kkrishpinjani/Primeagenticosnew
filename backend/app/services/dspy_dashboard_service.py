"""Analytical views over the DSPy pillar's real data — dashboard KPIs,
per-program insights and the durable event log. Same precedent as
`crewai_dashboard_service.py`/`observability_service.py`: project new read
models over existing tables rather than duplicating state.
"""

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.dspy import DspyDataset, DspyEvaluationRun, DspyExecution, DspyOptimizationRun, DspyProgram, DspySignature
from app.models.workflow import EventRecord
from app.schemas.dspy import (
    DspyDashboard,
    DspyEngineStatus,
    DspyInsights,
    DspyLogEvent,
    DspyLogResponse,
    DspyProgramInsight,
    DspyRecentExecution,
)


class DspyDashboardService:
    def engine_status(self) -> DspyEngineStatus:
        from app.services.dspy_engine import dspy_engine

        probe = dspy_engine.status()
        return DspyEngineStatus(
            engine="dspy",
            available=probe.get("available", False),
            version=probe.get("version"),
            interpreter=probe.get("interpreter"),
            detail=probe.get("detail", ""),
        )

    def dashboard(self, db: Session) -> DspyDashboard:
        total_programs = db.scalar(select(func.count(DspyProgram.id))) or 0
        total_signatures = db.scalar(select(func.count(DspySignature.id))) or 0
        total_datasets = db.scalar(select(func.count(DspyDataset.id))) or 0
        total_optimization_runs = db.scalar(select(func.count(DspyOptimizationRun.id))) or 0
        total_evaluation_runs = db.scalar(select(func.count(DspyEvaluationRun.id))) or 0

        executions = list(db.scalars(select(DspyExecution).order_by(DspyExecution.created_at.desc())))
        total_executions = len(executions)
        today = datetime.now(UTC).date()
        executions_today = sum(1 for e in executions if e.created_at.date() == today)
        success_rate = (
            round(100 * sum(1 for e in executions if e.success) / total_executions, 1) if total_executions else 0.0
        )

        eval_scores = [e.score for e in db.scalars(select(DspyEvaluationRun)) if e.score is not None]
        avg_eval_score = round(sum(eval_scores) / len(eval_scores), 1) if eval_scores else None

        recent = executions[:5]
        recent_executions = [
            DspyRecentExecution(
                runId=e.run_id,
                programId=e.program.program_id,
                programName=e.program.name,
                success=e.success,
                durationMs=e.duration_ms,
                createdAt=e.created_at,
            )
            for e in recent
        ]

        return DspyDashboard(
            totalPrograms=total_programs,
            totalSignatures=total_signatures,
            totalDatasets=total_datasets,
            totalExecutions=total_executions,
            executionsToday=executions_today,
            successRate=success_rate,
            totalOptimizationRuns=total_optimization_runs,
            totalEvaluationRuns=total_evaluation_runs,
            avgEvaluationScore=avg_eval_score,
            engine=self.engine_status(),
            recentExecutions=recent_executions,
        )

    def insights(self, db: Session) -> DspyInsights:
        programs = list(db.scalars(select(DspyProgram)))
        per_program = []
        for program in programs:
            runs = list(program.executions_log)
            per_program.append(
                DspyProgramInsight(
                    programId=program.program_id,
                    programName=program.name,
                    moduleType=program.module_type,
                    runs=len(runs),
                    successRate=round(100 * sum(1 for r in runs if r.success) / len(runs), 1) if runs else 100.0,
                    avgDurationMs=round(sum(r.duration_ms for r in runs) / len(runs)) if runs else 0,
                    bestScore=program.best_score,
                    version=program.version,
                )
            )
        return DspyInsights(perProgram=per_program)

    def logs(self, db: Session, before_id: int | None, limit: int) -> DspyLogResponse:
        query = select(EventRecord).where(EventRecord.channel == "dspy")
        if before_id is not None:
            query = query.where(EventRecord.id < before_id)
        query = query.order_by(EventRecord.id.desc()).limit(limit)
        rows = list(db.scalars(query))
        return DspyLogResponse(
            events=[
                DspyLogEvent(
                    id=str(e.id),
                    channel=e.channel,
                    level=e.level,
                    source=e.source,
                    message=e.message,
                    meta=e.meta or {},
                    createdAt=e.created_at,
                )
                for e in rows
            ]
        )


dspy_dashboard_service = DspyDashboardService()
