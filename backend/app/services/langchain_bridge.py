"""Shared LangChain wiring.

One place to build the LLM and to expose the platform's tools to any
LangChain-family runtime (LangChain agents, LangGraph, DeepAgents). Tools are
NOT reimplemented here â€” they delegate to the same `app.services.tools`
registry the native and CrewAI engines use, so behaviour is identical whichever
engine executes them.
"""

import json
import logging
from typing import Any

from app.core.errors import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.services.tools import registry as tool_registry

log = logging.getLogger(__name__)


def _unavailable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=detail)


def langchain_available() -> bool:
    try:
        import langchain_ollama  # noqa: F401
        return True
    except ImportError:
        return False


def build_llm(model: str, temperature: float = 0.3, max_tokens: int = 2048):
    """A LangChain chat model bound to the local Ollama server."""
    try:
        from langchain_ollama import ChatOllama
    except ImportError as exc:
        raise _unavailable(
            "langchain-ollama is not installed. Run: pip install langchain-ollama"
        ) from exc

    return ChatOllama(
        model=model,
        base_url=settings.OLLAMA_BASE_URL,
        temperature=temperature,
        num_predict=max_tokens,
        keep_alive=settings.OLLAMA_KEEP_ALIVE,
    )


def build_tools(tool_names: list[str], db: Session | None) -> list:
    """Wrap catalogue tools as LangChain StructuredTools."""
    try:
        from langchain_core.tools import StructuredTool
        from pydantic import create_model, Field
    except ImportError as exc:
        raise _unavailable("langchain-core is not installed.") from exc

    json_to_py = {
        "string": str,
        "integer": int,
        "number": float,
        "boolean": bool,
        "object": dict,
        "array": list,
    }

    built = []
    for display_name in tool_names:
        spec = tool_registry.TOOL_REGISTRY.get(display_name)
        if not spec:
            continue

        properties = spec.parameters.get("properties", {})
        required = set(spec.parameters.get("required", []))
        fields: dict[str, Any] = {}
        for field_name, field_spec in properties.items():
            py_type = json_to_py.get(field_spec.get("type", "string"), str)
            description = field_spec.get("description", "")
            if field_name in required:
                fields[field_name] = (py_type, Field(..., description=description))
            else:
                fields[field_name] = (
                    py_type | None,
                    Field(default=None, description=description),
                )

        args_model = create_model(f"{spec.key.title().replace('_', '')}Input", **fields)

        # Bind the loop variables now; a late-binding closure would make every
        # tool call the last one in the list.
        def _make(name: str, needs_db: bool):
            def _run(**kwargs: Any) -> str:
                cleaned = {k: v for k, v in kwargs.items() if v is not None}
                outcome = tool_registry.run_tool(name, cleaned, db if needs_db else None)
                if not outcome.success:
                    return f"Tool error: {outcome.error}"
                return json.dumps(outcome.output, default=str)[:4000]

            return _run

        built.append(
            StructuredTool.from_function(
                func=_make(display_name, spec.needs_db),
                name=spec.key,
                description=tool_registry.describe(spec),
                args_schema=args_model,
            )
        )

    return built


def tools_for_agent(agent, db: Session | None) -> list:
    """Only tools that are loaded AND have an implementation."""
    return build_tools([t.name for t in agent.tools if t.status == "Loaded"], db)
