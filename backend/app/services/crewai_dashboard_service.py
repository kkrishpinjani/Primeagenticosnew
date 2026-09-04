"""Analytical views over the CrewAI pillar's real data.

Deliberately projects new read models over `AgentRun` (the platform's single
execution ledger — see the sprint architecture note on why every run, crew or
solo, lands there) and the durable `EventRecord` table, rather than creating
parallel tables. Same precedent as `observability_service.py`.

A crew-triggered `AgentRun.triggered_by` is always `"crew:<crew_id>"` (see
`dynamic_crew.py`/`crewai_engine.py`); that's the only join back to `Crew`
these queries need.
"""

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.agent import AgentRun, Crew, CrewMember, CrewTask
from app.models.workflow import EventRecord
from app.schemas.crewai import (
    CrewAiAgentInsight,
    CrewAiCrewInsight,
    CrewAiDashboard,
    CrewAiEngineStatus,
    CrewAiExecution,
    CrewAiExecutionResponse,
    CrewAiInsights,
    CrewAiLogEvent,
    CrewAiLogResponse,
    CrewAiRecentRun,
)

TRIGGER_PREFIX = "crew:"


def _crew_id_from_trigger(triggered_by: str | None) -> str | None:
    if triggered_by and triggered_by.startswith(TRIGGER_PREFIX):
        return triggered_by[len(TRIGGER_PREFIX) :]
    return None


class CrewAiDashboardService:
    def _crew_runs(self, db: Session) -> list[AgentRun]:
        return list(
            db.scalars(select(AgentRun).where(AgentRun.triggered_by.like(f"{TRIGGER_PREFIX}%")))
        )

    def _crew_names(self, db: Session) -> dict[str, str]:
        return {c.crew_id: c.name for c in db.scalars(select(Crew))}

    def engine_status(self) -> CrewAiEngineStatus:
        from app.services.crewai_engine import crewai_engine

        probe = crewai_engine.status()
        return CrewAiEngineStatus(
            engine="crewai",
            available=probe.get("available", False),
            version=probe.get("version"),
            interpreter=probe.get("interpreter"),
            detail=probe.get("detail", ""),
        )

    def dashboard(self, db: Session) -> CrewAiDashboard:
        total_crews = db.scalar(select(func.count(Crew.id))) or 0
        total_agents = (
            db.scalar(select(func.count(func.distinct(CrewMember.agent_pk)))) or 0
        )
        total_tasks = db.scalar(select(func.count(CrewTask.id))) or 0

        runs = self._crew_runs(db)
        total_executions = len(runs)
        today = datetime.now(UTC).date()
        executions_today = sum(1 for r in runs if r.created_at.date() == today)
        success_rate = (
            round(100 * sum(1 for r in runs if r.success) / total_executions, 1)
            if total_executions
            else 0.0
        )

        crew_names = self._crew_names(db)
        recent = sorted(runs, key=lambda r: r.created_at, reverse=True)[:5]
        recent_runs = [
            CrewAiRecentRun(
                runId=r.run_id,
                crewId=_crew_id_from_trigger(r.triggered_by),
                crewName=crew_names.get(_crew_id_from_trigger(r.triggered_by) or ""),
                agentId=r.agent.agent_id,
                agentName=r.agent.name,
                success=r.success,
                durationMs=r.duration_ms,
                createdAt=r.created_at,
            )
            for r in recent
        ]

        return CrewAiDashboard(
            totalCrews=total_crews,
            totalAgents=total_agents,
            totalTasks=total_tasks,
            totalExecutions=total_executions,
            executionsToday=executions_today,
            successRate=success_rate,
            engine=self.engine_status(),
            recentRuns=recent_runs,
        )

    def executions(self, db: Session, page: int, page_size: int) -> CrewAiExecutionResponse:
        runs = sorted(self._crew_runs(db), key=lambda r: r.created_at, reverse=True)
        total = len(runs)
        start = max(page - 1, 0) * page_size
        page_rows = runs[start : start + page_size]
        crew_names = self._crew_names(db)

        executions = [
            CrewAiExecution(
                runId=r.run_id,
                crewId=_crew_id_from_trigger(r.triggered_by),
                crewName=crew_names.get(_crew_id_from_trigger(r.triggered_by) or ""),
                agentId=r.agent.agent_id,
                agentName=r.agent.name,
                input=r.input,
                output=r.output,
                success=r.success,
                durationMs=r.duration_ms,
                tokensUsed=r.tokens_used,
                error=r.error,
                createdAt=r.created_at,
            )
            for r in page_rows
        ]
        return CrewAiExecutionResponse(executions=executions, total=total)

    def logs(self, db: Session, before_id: int | None, limit: int) -> CrewAiLogResponse:
        query = select(EventRecord).where(EventRecord.channel == "crew")
        if before_id is not None:
            query = query.where(EventRecord.id < before_id)
        query = query.order_by(EventRecord.id.desc()).limit(limit)
        rows = list(db.scalars(query))
        return CrewAiLogResponse(
            events=[
                CrewAiLogEvent(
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

    def insights(self, db: Session) -> CrewAiInsights:
        runs = self._crew_runs(db)
        crew_names = self._crew_names(db)

        by_crew: dict[str, list[AgentRun]] = {}
        by_agent: dict[str, list[AgentRun]] = {}
        for r in runs:
            crew_id = _crew_id_from_trigger(r.triggered_by) or "unknown"
            by_crew.setdefault(crew_id, []).append(r)
            by_agent.setdefault(r.agent.agent_id, []).append(r)

        per_crew = [
            CrewAiCrewInsight(
                crewId=crew_id,
                crewName=crew_names.get(crew_id, crew_id),
                runs=len(rows),
                successRate=round(100 * sum(1 for x in rows if x.success) / len(rows), 1),
                avgDurationMs=round(sum(x.duration_ms for x in rows) / len(rows)),
            )
            for crew_id, rows in by_crew.items()
        ]
        per_agent = [
            CrewAiAgentInsight(
                agentId=agent_id,
                agentName=rows[0].agent.name,
                runs=len(rows),
                successRate=round(100 * sum(1 for x in rows if x.success) / len(rows), 1),
                avgDurationMs=round(sum(x.duration_ms for x in rows) / len(rows)),
            )
            for agent_id, rows in by_agent.items()
        ]

        return CrewAiInsights(perCrew=per_crew, perAgent=per_agent)


crewai_dashboard_service = CrewAiDashboardService()
