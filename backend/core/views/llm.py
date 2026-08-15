"""LLM runtime status. Ported from `app/api/v1/llm.py`."""

from rest_framework.response import Response
from rest_framework.views import APIView

from app.core.config import settings
from app.services.llm import llm_service


class LlmHealthView(APIView):
    def get(self, request):
        info = llm_service.health()
        info["configuredProvider"] = settings.LLM_PROVIDER
        info["maxToolIterations"] = settings.LLM_MAX_TOOL_ITERATIONS
        return Response(info)


class AgentEnginesView(APIView):
    def get(self, request):
        from app.services import langchain_agents

        reports = {r["engine"]: r for r in langchain_agents.status_report()}
        return Response(
            {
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
        )


class WorkflowEnginesView(APIView):
    def get(self, request):
        from app.services import langgraph_engine

        lg = langgraph_engine.status_report()
        return Response(
            {
                "engines": [
                    {
                        "value": "native",
                        "label": "PrimeAgenticOS runtime",
                        "available": True,
                        "detail": (
                            "Graph walk with the richest per-node trace. "
                            "No checkpoint store needed."
                        ),
                    },
                    {
                        "value": "langgraph",
                        "label": f"LangGraph {lg.get('version', '')}".strip(),
                        "available": lg["available"],
                        "detail": lg["detail"],
                    },
                ]
            }
        )


class CrewEnginesView(APIView):
    def get(self, request):
        from app.services.crewai_engine import crewai_engine

        crewai_status = crewai_engine.status()
        version = crewai_status.get("version") or ""
        return Response(
            {
                "engines": [
                    {
                        "value": "native",
                        "label": "PrimeAgenticOS runtime",
                        "available": True,
                        "detail": (
                            "Supports mid-run approval gates that pause and resume a crew."
                        ),
                        "supportsApprovalGates": True,
                    },
                    {
                        "value": "crewai",
                        "label": f"CrewAI {version}".strip(),
                        "available": crewai_status["available"],
                        "detail": crewai_status.get("detail", ""),
                        "supportsApprovalGates": False,
                    },
                ]
            }
        )


class IntegrationsView(APIView):
    def get(self, request):
        from app.services import langsmith_tracing
        from app.services.integrations import dify_client, n8n_client
        from app.services.langflow_client import langflow_client

        return Response(
            {
                "integrations": [
                    langsmith_tracing.status(),
                    langflow_client.status(),
                    n8n_client.status(),
                    dify_client.status(),
                    {
                        "name": "smtp",
                        "configured": False,
                        "detail": (
                            "Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD to send email."
                        ),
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
        )


class ModelsView(APIView):
    def get(self, request):
        return Response(
            {
                "provider": settings.LLM_PROVIDER,
                "defaultModel": settings.OLLAMA_DEFAULT_MODEL,
                "models": llm_service.list_models(),
            }
        )
