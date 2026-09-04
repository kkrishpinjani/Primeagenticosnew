"""Runtime schemas.

Field names are camelCase to match the frontend contract established in the
Sprint 2 reference (`agentId`, `llmProvider`, `toolCount`, …), so the UI types
and these models stay one-to-one.
"""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

AgentStatus = Literal["Ready", "Running", "Disabled", "Failed"]
ToolStatus = Literal["Loaded", "Disabled", "Failed"]
ToolHealth = Literal["Healthy", "Degraded", "Down"]
CrewStatus = Literal["Idle", "Running", "Paused", "Failed"]
ExecutionOrder = Literal["sequential", "hierarchical", "parallel"]
CrewEngine = Literal["native", "crewai"]
AgentEngine = Literal["native", "langchain", "deepagents"]


# --------------------------------------------------------------------------
# Tools
# --------------------------------------------------------------------------
class ToolSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    toolId: str = Field(validation_alias="tool_id")
    name: str
    description: str
    category: str
    version: str
    status: ToolStatus
    health: ToolHealth
    icon: str
    docsUrl: str | None = Field(default=None, validation_alias="docs_url")
    invocations: int
    avgLatencyMs: int = Field(validation_alias="avg_latency_ms")


class ToolListResponse(BaseModel):
    tools: list[ToolSummary]


class ToolExecuteRequest(BaseModel):
    input: dict[str, Any] = Field(default_factory=dict)


class ToolExecuteResult(BaseModel):
    success: bool
    output: Any
    durationMs: int
    error: str | None = None


# --------------------------------------------------------------------------
# Agents
# --------------------------------------------------------------------------
class AgentBase(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = ""
    role: str = "Specialist"
    llmProvider: str = "anthropic"
    llmModel: str = "claude-sonnet-5"
    temperature: float = Field(default=0.3, ge=0.0, le=2.0)
    maxTokens: int = Field(default=4096, ge=256, le=200_000)
    systemPrompt: str = ""
    engine: AgentEngine = "native"
    memoryEnabled: bool = True
    graphragEnabled: bool = False


class AgentCreate(AgentBase):
    """Tools are attached by public id at create/update time."""

    toolIds: list[str] = Field(default_factory=list)


class AgentUpdate(AgentCreate):
    pass


class AgentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    agentId: str = Field(validation_alias="agent_id")
    name: str
    description: str
    role: str
    llmProvider: str = Field(validation_alias="llm_provider")
    llmModel: str = Field(validation_alias="llm_model")
    temperature: float
    maxTokens: int = Field(validation_alias="max_tokens")
    systemPrompt: str = Field(validation_alias="system_prompt")
    status: AgentStatus
    engine: AgentEngine
    memoryEnabled: bool = Field(validation_alias="memory_enabled")
    graphragEnabled: bool = Field(validation_alias="graphrag_enabled")
    toolCount: int = Field(validation_alias="tool_count")
    executions: int
    avgDurationMs: int = Field(validation_alias="avg_duration_ms")
    successRate: float = Field(validation_alias="success_rate")
    tools: list[ToolSummary] = Field(default_factory=list)
    createdAt: datetime = Field(validation_alias="created_at")
    updatedAt: datetime = Field(validation_alias="updated_at")


class AgentListResponse(BaseModel):
    agents: list[AgentOut]


class AgentCloneRequest(BaseModel):
    name: str | None = None


class AgentExecutionRequest(BaseModel):
    input: str = Field(min_length=1)
    context: dict[str, Any] | None = None
    memory: bool | None = None
    graphrag: bool | None = None


class ToolCallTrace(BaseModel):
    tool: str
    durationMs: int
    status: Literal["ok", "error"]


class AgentExecutionResult(BaseModel):
    runId: str
    success: bool
    output: str
    durationMs: int
    toolCalls: int
    tokensUsed: int
    trace: list[ToolCallTrace] = Field(default_factory=list)
    error: str | None = None


class AgentRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    runId: str = Field(validation_alias="run_id")
    input: str
    output: str
    success: bool
    durationMs: int = Field(validation_alias="duration_ms")
    toolCalls: int = Field(validation_alias="tool_calls")
    tokensUsed: int = Field(validation_alias="tokens_used")
    error: str | None = None
    createdAt: datetime = Field(validation_alias="created_at")


# --------------------------------------------------------------------------
# Crews
# --------------------------------------------------------------------------
class CrewMemberIn(BaseModel):
    agentId: str
    role: str = "Worker"


class CrewMemberOut(BaseModel):
    agentId: str
    name: str
    role: str
    status: AgentStatus
    position: int


class CrewCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = ""
    managerAgentId: str | None = None
    executionOrder: ExecutionOrder = "sequential"
    engine: CrewEngine = "native"
    sharedMemory: bool = True
    workflowBinding: str | None = None
    members: list[CrewMemberIn] = Field(default_factory=list)


class CrewUpdate(CrewCreate):
    pass


class CrewOut(BaseModel):
    crewId: str
    name: str
    description: str
    managerAgentId: str | None
    managerName: str | None
    executionOrder: ExecutionOrder
    engine: CrewEngine
    sharedMemory: bool
    workflowBinding: str | None
    status: CrewStatus
    executions: int
    members: list[CrewMemberOut]
    createdAt: datetime
    updatedAt: datetime


class CrewListResponse(BaseModel):
    crews: list[CrewOut]


class CrewTaskIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    agentId: str | None = None
    description: str = ""
    expectedOutput: str = ""
    position: int = 0


class CrewTaskOut(BaseModel):
    taskId: str
    crewId: str
    name: str
    agentId: str | None
    agentName: str | None
    description: str
    expectedOutput: str
    position: int
    createdAt: datetime
    updatedAt: datetime


class CrewTaskListResponse(BaseModel):
    tasks: list[CrewTaskOut]


class CrewStepResult(BaseModel):
    agentId: str
    agentName: str
    role: str
    output: str
    # None when the engine cannot measure this step. Reported as unknown rather
    # than zero, which would read as "instant".
    durationMs: int | None
    toolCalls: int
    success: bool


class CrewExecutionResult(BaseModel):
    crewId: str
    success: bool
    totalDurationMs: int
    steps: list[CrewStepResult]
    summary: str
