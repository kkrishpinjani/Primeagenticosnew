"""Versioned API router aggregation."""

from fastapi import APIRouter

from app.api.v1 import (
    agents,
    approvals,
    auth,
    crews,
    dashboard,
    knowledge,
    llm,
    monitoring,
    platform,
    runtime,
    tools,
    workflows,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(dashboard.router)
api_router.include_router(agents.router)
api_router.include_router(tools.router)
api_router.include_router(crews.router)
api_router.include_router(llm.router)
api_router.include_router(workflows.router)
api_router.include_router(approvals.router)
api_router.include_router(knowledge.router)
api_router.include_router(platform.router)
api_router.include_router(platform.mcp_router)
api_router.include_router(monitoring.router)
api_router.include_router(runtime.router)

__all__ = ["api_router"]
