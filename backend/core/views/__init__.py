"""View modules, one per ported FastAPI router."""

from core.views import (  # noqa: F401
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
