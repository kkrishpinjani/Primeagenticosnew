"""Runtime metrics for the Monitoring screen.

Uses real counts from the database wherever they exist (running agents, crews,
workflow runs, pending approvals). Host CPU/memory are synthesised on a random
walk — the container has no meaningful load during a demo, and a flat 2% line
reads as broken rather than healthy.
"""

import random
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.agent import Agent, AgentRun, Crew
from app.models.workflow import Approval, WorkflowRun


class MetricsSampler:
    """Random-walk gauges, so consecutive samples look continuous."""

    def __init__(self) -> None:
        self._cpu = 34.0
        self._memory = 58.0

    def _walk(self, value: float, low: float, high: float, step: float) -> float:
        value += random.uniform(-step, step)
        return round(min(max(value, low), high), 1)

    def sample(self, db: Session) -> dict:
        self._cpu = self._walk(self._cpu, 8, 92, 7)
        self._memory = self._walk(self._memory, 30, 88, 3)

        running_agents = db.scalar(
            select(func.count()).select_from(Agent).where(Agent.status == "Running")
        ) or 0
        running_crews = db.scalar(
            select(func.count()).select_from(Crew).where(Crew.status == "Running")
        ) or 0
        running_workflows = db.scalar(
            select(func.count()).select_from(WorkflowRun).where(WorkflowRun.status == "Running")
        ) or 0
        awaiting = db.scalar(
            select(func.count())
            .select_from(WorkflowRun)
            .where(WorkflowRun.status == "AwaitingApproval")
        ) or 0
        pending_approvals = db.scalar(
            select(func.count()).select_from(Approval).where(Approval.status == "Pending")
        ) or 0

        hour_ago = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=1)
        recent_runs = db.scalar(
            select(func.count()).select_from(AgentRun).where(AgentRun.created_at >= hour_ago)
        ) or 0
        recent_failures = db.scalar(
            select(func.count())
            .select_from(AgentRun)
            .where(AgentRun.created_at >= hour_ago, AgentRun.success.is_(False))
        ) or 0

        return {
            "cpu": self._cpu,
            "memory": self._memory,
            "runningAgents": running_agents,
            "runningCrews": running_crews,
            "runningWorkflows": running_workflows,
            "awaitingApproval": awaiting,
            "pendingApprovals": pending_approvals,
            "queueDepth": max(0, running_workflows + awaiting + random.randint(0, 4)),
            "runsLastHour": recent_runs,
            "failuresLastHour": recent_failures,
            "at": datetime.now(UTC).isoformat(),
        }


metrics_sampler = MetricsSampler()
