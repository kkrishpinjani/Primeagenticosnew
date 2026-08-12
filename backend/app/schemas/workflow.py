"""Orchestration schemas (camelCase, matching the frontend contract)."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

WorkflowStatus = Literal["Draft", "Published", "Archived"]
WorkflowEngine = Literal["native", "langgraph"]
RunStatus = Literal[
    "Running", "Paused", "AwaitingApproval", "Completed", "Failed", "Cancelled"
]
ApprovalStatus = Literal["Pending", "Approved", "Rejected", "Escalated"]
Priority = Literal["Low", "Medium", "High", "Critical"]

# Node kinds the executor understands. `data.kind` on each React Flow node.
NodeKind = Literal[
    "trigger", "agent", "crew", "approval", "tool", "n8n", "dify", "notification", "end"
]


# --------------------------------------------------------------------- Graph
class GraphNode(BaseModel):
    id: str
    type: str = "agenticNode"
    position: dict[str, float]
    data: dict[str, Any] = Field(default_factory=dict)


class GraphEdge(BaseModel):
    id: str
    source: str
    target: str
    label: str | None = None
    animated: bool = False


# ------------------------------------------------------------------ Workflow
class WorkflowCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str = ""
    trigger: str = "manual"
    engine: WorkflowEngine = "native"
    nodes: list[GraphNode] = Field(default_factory=list)
    edges: list[GraphEdge] = Field(default_factory=list)


class WorkflowUpdate(WorkflowCreate):
    status: WorkflowStatus = "Draft"


class WorkflowOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    workflowId: str = Field(validation_alias="workflow_id")
    name: str
    description: str
    trigger: str
    status: WorkflowStatus
    engine: WorkflowEngine
    isEnabled: bool = Field(validation_alias="is_enabled")
    nodes: list[dict]
    edges: list[dict]
    executions: int
    successRate: float = Field(validation_alias="success_rate")
    avgDurationMs: int = Field(validation_alias="avg_duration_ms")
    createdAt: datetime = Field(validation_alias="created_at")
    updatedAt: datetime = Field(validation_alias="updated_at")


class WorkflowListResponse(BaseModel):
    workflows: list[WorkflowOut]


# ----------------------------------------------------------------- Execution
class RunStep(BaseModel):
    nodeId: str
    label: str
    kind: str
    status: Literal["ok", "error", "waiting", "skipped"]
    durationMs: int
    detail: str


class WorkflowRunOut(BaseModel):
    runId: str
    workflowId: str
    workflowName: str
    status: RunStatus
    trigger: str
    input: str
    steps: list[RunStep]
    currentNode: str | None
    durationMs: int
    error: str | None
    startedAt: datetime
    finishedAt: datetime | None


class WorkflowRunListResponse(BaseModel):
    runs: list[WorkflowRunOut]


class ExecuteWorkflowRequest(BaseModel):
    input: str = ""
    trigger: str = "manual"


class RunControlRequest(BaseModel):
    """Optional operator note recorded against a pause or cancel."""

    note: str = ""


# ----------------------------------------------------------------- Approvals
class ApprovalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    approvalId: str = Field(validation_alias="approval_id")
    title: str
    description: str
    requester: str
    category: str
    status: ApprovalStatus
    priority: Priority
    riskScore: int = Field(validation_alias="risk_score")
    payload: dict
    runId: str | None = Field(default=None, validation_alias="run_id")
    nodeId: str | None = Field(default=None, validation_alias="node_id")
    decidedBy: str | None = Field(default=None, validation_alias="decided_by")
    decidedAt: datetime | None = Field(default=None, validation_alias="decided_at")
    decisionNote: str | None = Field(default=None, validation_alias="decision_note")
    slaDueAt: datetime | None = Field(default=None, validation_alias="sla_due_at")
    createdAt: datetime = Field(validation_alias="created_at")


class ApprovalListResponse(BaseModel):
    approvals: list[ApprovalOut]
    counts: dict[str, int]


class ApprovalDecision(BaseModel):
    note: str = ""


class ApprovalCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = ""
    category: str = "Manual"
    priority: Priority = "Medium"
    payload: dict = Field(default_factory=dict)


# ---------------------------------------------------------------- Monitoring
class EventOut(BaseModel):
    seq: int
    channel: str
    level: str
    source: str
    message: str
    meta: dict
    at: str


class MonitoringSnapshot(BaseModel):
    metrics: dict
    events: list[EventOut]
    history: list[dict]
