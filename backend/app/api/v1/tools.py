"""Tool catalogue endpoints."""

from fastapi import APIRouter, HTTPException, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.agent import (
    ToolExecuteRequest,
    ToolExecuteResult,
    ToolListResponse,
    ToolSummary,
)
from app.services.tool_loader import tool_loader

router = APIRouter(prefix="/tools", tags=["Tools"])


def _require(db, tool_id: str):
    tool = tool_loader.get(db, tool_id)
    if not tool:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Tool '{tool_id}' was not found",
        )
    return tool


@router.get("", response_model=ToolListResponse, summary="List loaded tools")
def list_tools(db: DbSession, user: CurrentUser) -> ToolListResponse:
    return ToolListResponse(
        tools=[ToolSummary.model_validate(t) for t in tool_loader.list_tools(db)]
    )


@router.get("/{tool_id}", response_model=ToolSummary, summary="Get one tool")
def get_tool(tool_id: str, db: DbSession, user: CurrentUser) -> ToolSummary:
    return ToolSummary.model_validate(_require(db, tool_id))


@router.post("/{tool_id}/execute", response_model=ToolExecuteResult,
             summary="Invoke a tool directly")
def execute_tool(
    tool_id: str, payload: ToolExecuteRequest, db: DbSession, user: CurrentUser
) -> ToolExecuteResult:
    tool = _require(db, tool_id)
    # The catalogue's "Execute" button sends no arguments; give each tool a
    # representative payload so the click does real work.
    args = payload.input or tool_loader.default_payload(tool)
    return tool_loader.execute(db, tool, args)


@router.post("/{tool_id}/toggle", response_model=ToolSummary,
             summary="Enable or disable a tool")
def toggle_tool(tool_id: str, db: DbSession, user: CurrentUser) -> ToolSummary:
    tool = _require(db, tool_id)
    tool.status = "Disabled" if tool.status == "Loaded" else "Loaded"
    db.commit()
    db.refresh(tool)
    return ToolSummary.model_validate(tool)
