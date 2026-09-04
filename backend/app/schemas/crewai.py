"""Schemas for the CrewAI pillar's dashboard, execution history, logs and
insights endpoints — everything that is not already covered by the Crew/Task
schemas in `app/schemas/agent.py`. Field names are camelCase to match the
frontend `types/crewai.ts` contract.
"""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class CrewAiEngineStatus(BaseModel):
    engine: str
    available: bool
    version: str | None = None
    interpreter: str | None = None
    detail: str = ""


class CrewAiRecentRun(BaseModel):
    runId: str
    crewId: str | None
    crewName: str | None
    agentId: str
    agentName: str
    success: bool
    durationMs: int
    createdAt: datetime


class CrewAiDashboard(BaseModel):
    totalCrews: int
    totalAgents: int
    totalTasks: int
    totalExecutions: int
    executionsToday: int
    successRate: float
    engine: CrewAiEngineStatus
    recentRuns: list[CrewAiRecentRun] = Field(default_factory=list)


class CrewAiExecution(BaseModel):
    runId: str
    crewId: str | None
    crewName: str | None
    agentId: str
    agentName: str
    input: str
    output: str
    success: bool
    durationMs: int
    tokensUsed: int
    error: str | None = None
    createdAt: datetime


class CrewAiExecutionResponse(BaseModel):
    executions: list[CrewAiExecution]
    total: int


class CrewAiLogEvent(BaseModel):
    id: str
    channel: str
    level: str
    source: str
    message: str
    meta: dict[str, Any] = Field(default_factory=dict)
    createdAt: datetime


class CrewAiLogResponse(BaseModel):
    events: list[CrewAiLogEvent]


class CrewAiAgentInsight(BaseModel):
    agentId: str
    agentName: str
    runs: int
    successRate: float
    avgDurationMs: int


class CrewAiCrewInsight(BaseModel):
    crewId: str
    crewName: str
    runs: int
    successRate: float
    avgDurationMs: int


class CrewAiInsights(BaseModel):
    perCrew: list[CrewAiCrewInsight] = Field(default_factory=list)
    perAgent: list[CrewAiAgentInsight] = Field(default_factory=list)
