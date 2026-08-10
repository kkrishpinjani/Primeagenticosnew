"""LLM runtime status and the list of models that can actually run."""

from fastapi import APIRouter

from app.core.config import settings
from app.core.deps import CurrentUser
from app.services.llm import llm_service

router = APIRouter(prefix="/llm", tags=["LLM Runtime"])


@router.get("/health", summary="Is the model server reachable?")
def health(user: CurrentUser) -> dict:
    info = llm_service.health()
    info["configuredProvider"] = settings.LLM_PROVIDER
    info["maxToolIterations"] = settings.LLM_MAX_TOOL_ITERATIONS
    return info


@router.get("/agent-engines", summary="Runtimes that can execute a single agent")
def agent_engines(user: CurrentUser) -> dict:
    from app.services import langchain_agents

    reports = {r["engine"]: r for r in langchain_agents.status_report()}
    return {
        "engines": [
            {
                "value": "native",
                "label": "PrimeAgenticOS runtime",
                "available": True,
                "detail": (
                    "Direct tool-use loop against the model. Fastest, with a "
                    "per-call tool trace and timings."
                ),
            },
            {
                "value": "langchain",
                "label": f"LangChain {reports['langchain'].get('version', '')}".strip(),
                "available": reports["langchain"]["available"],
                "detail": reports["langchain"]["detail"],
            },
            {
                "value": "deepagents",
                "label": "DeepAgents",
                "available": reports["deepagents"]["available"],
                "detail": reports["deepagents"]["detail"],
            },
        ]
    }


@router.get("/workflow-engines", summary="Runtimes that can execute a workflow graph")
def workflow_engines(user: CurrentUser) -> dict:
    from app.services import langgraph_engine

    lg = langgraph_engine.status_report()
    return {
        "engines": [
            {
                "value": "native",
                "label": "PrimeAgenticOS runtime",
                "available": True,
                "detail": "Graph walk with the richest per-node trace. No checkpoint store needed.",
            },
            {
                "value": "langgraph",
                "label": f"LangGraph {lg.get('version', '')}".strip(),
                "available": lg["available"],
                "detail": lg["detail"],
            },
        ]
    }


@router.get("/engines", summary="Available crew execution engines")
def engines(user: CurrentUser) -> dict:
    """
    Both engines are real. They differ in capability, so the choice is exposed
    per crew rather than decided globally.
    """
    from app.services.crewai_engine import crewai_engine

    crewai_status = crewai_engine.status()
    version = crewai_status.get("version") or ""
    crewai_label = f"CrewAI {version}".strip()

    return {
        "engines": [
            {
                "value": "native",
                "label": "PrimeAgenticOS runtime",
                "available": True,
                "detail": "Supports mid-run approval gates that pause and resume a crew.",
                "supportsApprovalGates": True,
            },
            {
                "value": "crewai",
                "label": crewai_label,
                "available": crewai_status["available"],
                "detail": crewai_status.get("detail", ""),
                "supportsApprovalGates": False,
            },
        ]
    }


@router.get("/integrations", summary="Which external systems are wired up")
def integrations(user: CurrentUser) -> dict:
    """Honest configuration status for every outbound integration."""
    from app.services import langsmith_tracing
    from app.services.integrations import dify_client, n8n_client
    from app.services.langflow_client import langflow_client

    return {
        "integrations": [
            langsmith_tracing.status(),
            langflow_client.status(),
            n8n_client.status(),
            dify_client.status(),
            {
                "name": "smtp",
                "configured": False,
                "detail": "Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD to send email.",
            },
            {
                "name": "slack",
                "configured": False,
                "detail": "Set SLACK_BOT_TOKEN to post to Slack.",
            },
            {
                "name": "sap",
                "configured": False,
                "detail": "Set SAP_BASE_URL, SAP_CLIENT, SAP_USER, SAP_PASSWORD.",
            },
        ]
    }


@router.get("/models", summary="Models available on this machine")
def models(user: CurrentUser) -> dict:
    """
    The real, locally pulled models — not a hardcoded list. An agent can only
    be configured with something that can actually run.
    """
    return {
        "provider": settings.LLM_PROVIDER,
        "defaultModel": settings.OLLAMA_DEFAULT_MODEL,
        "models": llm_service.list_models(),
    }
