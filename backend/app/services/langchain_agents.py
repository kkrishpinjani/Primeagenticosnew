"""LangChain and DeepAgents execution engines.

Both build on `langchain_bridge`, so an agent's tools behave identically no
matter which engine runs it. Results are normalised into the same
`AgentExecutionResult` the native and CrewAI paths return, so the UI is engine-
agnostic.

  langchain  â€” `create_agent`, a ReAct loop over the agent's tools.
  deepagents â€” `create_deep_agent`, which adds planning, a virtual filesystem
               and sub-agents. Better on long multi-step work, slower on
               anything short.
"""

import logging
import time
from typing import Any

from app.core.errors import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.schemas.agent import AgentExecutionResult, ToolCallTrace
from app.services import langsmith_tracing
from app.services.langchain_bridge import build_llm, tools_for_agent

log = logging.getLogger(__name__)


def _unavailable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=detail)


def available(engine: str) -> bool:
    try:
        if engine == "deepagents":
            import deepagents  # noqa: F401
        else:
            from langchain.agents import create_agent  # noqa: F401
        return True
    except ImportError:
        return False


def status_report() -> list[dict]:
    reports = []
    try:
        import langchain

        reports.append(
            {
                "engine": "langchain",
                "available": True,
                "version": getattr(langchain, "__version__", "installed"),
                "detail": "ReAct agent loop over the agent's attached tools.",
            }
        )
    except ImportError:
        reports.append(
            {
                "engine": "langchain",
                "available": False,
                "detail": "langchain is not installed. Run: pip install langchain langchain-ollama",
            }
        )

    try:
        import deepagents  # noqa: F401

        reports.append(
            {
                "engine": "deepagents",
                "available": True,
                "version": "installed",
                "detail": (
                    "Adds planning, a virtual filesystem and sub-agents. Suited to "
                    "long multi-step work; slower on short tasks."
                ),
            }
        )
    except ImportError:
        reports.append(
            {
                "engine": "deepagents",
                "available": False,
                "detail": "deepagents is not installed. Run: pip install deepagents",
            }
        )
    return reports


def _extract(result: Any) -> tuple[str, list[ToolCallTrace], int]:
    """Pull the final answer, tool trace and token count out of the message list."""
    messages = result.get("messages", []) if isinstance(result, dict) else []

    trace: list[ToolCallTrace] = []
    tokens = 0
    final = ""

    for message in messages:
        usage = getattr(message, "usage_metadata", None) or {}
        tokens += usage.get("total_tokens", 0) or 0

        # A ToolMessage records that a tool actually ran.
        if message.__class__.__name__ == "ToolMessage":
            content = str(getattr(message, "content", ""))
            trace.append(
                ToolCallTrace(
                    tool=getattr(message, "name", "tool"),
                    durationMs=0,  # the runtime does not expose per-call timing
                    status="error" if content.startswith("Tool error:") else "ok",
                )
            )
        elif message.__class__.__name__ == "AIMessage":
            text = getattr(message, "content", "")
            if isinstance(text, list):
                text = " ".join(
                    part.get("text", "") for part in text if isinstance(part, dict)
                )
            if text and str(text).strip():
                final = str(text).strip()

    return final, trace, tokens


def execute(
    db: Session, agent, prompt: str, engine: str, model: str, system_prompt: str
) -> AgentExecutionResult:
    """Run one agent turn on the LangChain or DeepAgents runtime."""
    if not available(engine):
        raise _unavailable(f"The '{engine}' runtime is not installed.")

    langsmith_tracing.configure()
    started = time.perf_counter()

    llm = build_llm(model, agent.temperature, agent.max_tokens)
    tools = tools_for_agent(agent, db)

    try:
        if engine == "deepagents":
            from deepagents import create_deep_agent

            runnable = create_deep_agent(
                model=llm, tools=tools, system_prompt=system_prompt
            )
        else:
            from langchain.agents import create_agent

            runnable = create_agent(model=llm, tools=tools, system_prompt=system_prompt)

        config = {
            "recursion_limit": max(6, settings.LLM_MAX_TOOL_ITERATIONS * 3),
            **langsmith_tracing.run_metadata(engine, agent=agent.name),
        }
        result = runnable.invoke({"messages": [{"role": "user", "content": prompt}]}, config)

    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 - surfaced as a failed run
        duration = int((time.perf_counter() - started) * 1000)
        return AgentExecutionResult(
            runId="",
            success=False,
            output="",
            durationMs=duration,
            toolCalls=0,
            tokensUsed=0,
            trace=[],
            error=f"{engine} run failed: {exc}",
        )

    output, trace, tokens = _extract(result)
    duration = int((time.perf_counter() - started) * 1000)

    if not output:
        return AgentExecutionResult(
            runId="", success=False, output="", durationMs=duration,
            toolCalls=len(trace), tokensUsed=tokens, trace=trace,
            error=f"The {engine} runtime returned no final answer.",
        )

    return AgentExecutionResult(
        runId="",
        success=True,
        output=output,
        durationMs=duration,
        toolCalls=len(trace),
        tokensUsed=tokens,
        trace=trace,
        error=None if all(t.status == "ok" for t in trace) else "One or more tool calls failed",
    )
