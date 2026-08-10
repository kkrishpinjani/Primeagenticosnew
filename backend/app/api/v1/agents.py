"""Agent management and execution endpoints."""

from fastapi import APIRouter, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.agent import (
    AgentCloneRequest,
    AgentCreate,
    AgentExecutionRequest,
    AgentExecutionResult,
    AgentListResponse,
    AgentOut,
    AgentRunOut,
    AgentUpdate,
)
from app.services.agent_factory import agent_factory

router = APIRouter(prefix="/agents", tags=["Agents"])


@router.get("", response_model=AgentListResponse, summary="List all agents")
def list_agents(db: DbSession, user: CurrentUser) -> AgentListResponse:
    agents = agent_factory.list_agents(db)
    return AgentListResponse(agents=[AgentOut.model_validate(a) for a in agents])


@router.post("", response_model=AgentOut, status_code=status.HTTP_201_CREATED,
             summary="Create an agent")
def create_agent(payload: AgentCreate, db: DbSession, user: CurrentUser) -> AgentOut:
    return AgentOut.model_validate(agent_factory.create(db, payload))


@router.get("/{agent_id}", response_model=AgentOut, summary="Get one agent")
def get_agent(agent_id: str, db: DbSession, user: CurrentUser) -> AgentOut:
    return AgentOut.model_validate(agent_factory.get(db, agent_id))


@router.put("/{agent_id}", response_model=AgentOut, summary="Update an agent")
def update_agent(
    agent_id: str, payload: AgentUpdate, db: DbSession, user: CurrentUser
) -> AgentOut:
    return AgentOut.model_validate(agent_factory.update(db, agent_id, payload))


@router.delete("/{agent_id}", status_code=status.HTTP_204_NO_CONTENT,
               summary="Delete an agent")
def delete_agent(agent_id: str, db: DbSession, user: CurrentUser) -> None:
    agent_factory.delete(db, agent_id)


@router.post("/{agent_id}/clone", response_model=AgentOut,
             status_code=status.HTTP_201_CREATED, summary="Clone an agent")
def clone_agent(
    agent_id: str, payload: AgentCloneRequest, db: DbSession, user: CurrentUser
) -> AgentOut:
    return AgentOut.model_validate(agent_factory.clone(db, agent_id, payload.name))


@router.post("/{agent_id}/enable", response_model=AgentOut, summary="Enable an agent")
def enable_agent(agent_id: str, db: DbSession, user: CurrentUser) -> AgentOut:
    return AgentOut.model_validate(agent_factory.set_enabled(db, agent_id, True))


@router.post("/{agent_id}/disable", response_model=AgentOut, summary="Disable an agent")
def disable_agent(agent_id: str, db: DbSession, user: CurrentUser) -> AgentOut:
    return AgentOut.model_validate(agent_factory.set_enabled(db, agent_id, False))


@router.post("/{agent_id}/execute", response_model=AgentExecutionResult,
             summary="Run an agent")
def execute_agent(
    agent_id: str, payload: AgentExecutionRequest, db: DbSession, user: CurrentUser
) -> AgentExecutionResult:
    return agent_factory.execute(db, agent_id, payload)


@router.get("/{agent_id}/runs", response_model=list[AgentRunOut],
            summary="Recent runs for an agent")
def agent_runs(agent_id: str, db: DbSession, user: CurrentUser) -> list[AgentRunOut]:
    return [AgentRunOut.model_validate(r) for r in agent_factory.runs(db, agent_id)]


@router.post("/{agent_id}/tools", response_model=AgentOut, summary="Attach a tool")
def attach_tool(
    agent_id: str, body: dict, db: DbSession, user: CurrentUser
) -> AgentOut:
    return AgentOut.model_validate(
        agent_factory.attach_tool(db, agent_id, body.get("toolId", ""))
    )


@router.delete("/{agent_id}/tools/{tool_id}", response_model=AgentOut,
               summary="Detach a tool")
def detach_tool(
    agent_id: str, tool_id: str, db: DbSession, user: CurrentUser
) -> AgentOut:
    return AgentOut.model_validate(agent_factory.detach_tool(db, agent_id, tool_id))
