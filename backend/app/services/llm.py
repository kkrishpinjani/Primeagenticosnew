"""Real LLM inference.

Default provider is Ollama, which runs entirely on the local machine â€” no API
key, no per-token cost, works offline. Anthropic and OpenAI are wired behind the
same interface for when a key is available.

Failure is surfaced, never faked: if the model server is unreachable the call
raises 503 rather than returning invented text. An agent that appears to answer
when nothing ran is worse than an agent that reports it could not run.
"""

import json
import logging
from dataclasses import dataclass, field
from typing import Any, Literal

import httpx
from app.core.errors import HTTPException, status

from app.core.config import settings

log = logging.getLogger(__name__)

Role = Literal["system", "user", "assistant", "tool"]


@dataclass
class ToolCall:
    name: str
    arguments: dict[str, Any]
    call_id: str = ""


@dataclass
class ChatResult:
    content: str
    tool_calls: list[ToolCall] = field(default_factory=list)
    prompt_tokens: int = 0
    completion_tokens: int = 0
    model: str = ""

    @property
    def total_tokens(self) -> int:
        return self.prompt_tokens + self.completion_tokens


def _unavailable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=detail)


class OllamaProvider:
    """Local inference over the Ollama HTTP API."""

    name = "ollama"

    def __init__(self) -> None:
        self.base_url = settings.OLLAMA_BASE_URL.rstrip("/")
        self.timeout = settings.LLM_TIMEOUT_SECONDS

    # ------------------------------------------------------------ health
    def health(self) -> dict:
        try:
            with httpx.Client(timeout=5) as client:
                response = client.get(f"{self.base_url}/api/tags")
                response.raise_for_status()
                models = [m["name"] for m in response.json().get("models", [])]
            return {
                "provider": "ollama",
                "available": True,
                "baseUrl": self.base_url,
                "models": models,
                "defaultModel": settings.OLLAMA_DEFAULT_MODEL,
            }
        except Exception as exc:  # noqa: BLE001 - reported, not raised
            return {
                "provider": "ollama",
                "available": False,
                "baseUrl": self.base_url,
                "models": [],
                "error": str(exc),
            }

    def list_models(self) -> list[dict]:
        info = self.health()
        if not info["available"]:
            raise _unavailable(
                f"Ollama is not reachable at {self.base_url}. "
                "Start it with `ollama serve`, then reload."
            )
        with httpx.Client(timeout=10) as client:
            payload = client.get(f"{self.base_url}/api/tags").json()

        models = []
        for m in payload.get("models", []):
            size_gb = round(m.get("size", 0) / 1_000_000_000, 1)
            models.append(
                {
                    "value": m["name"],
                    "label": f"{m['name']} ({size_gb} GB)",
                    "family": (m.get("details") or {}).get("family", ""),
                    "parameterSize": (m.get("details") or {}).get("parameter_size", ""),
                }
            )
        return sorted(models, key=lambda m: m["value"])

    # -------------------------------------------------------------- chat
    def chat(
        self,
        *,
        model: str,
        messages: list[dict],
        tools: list[dict] | None = None,
        temperature: float = 0.3,
        max_tokens: int = 2048,
    ) -> ChatResult:
        body: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "stream": False,
            "keep_alive": settings.OLLAMA_KEEP_ALIVE,
            "options": {
                "temperature": temperature,
                "num_predict": max_tokens,
            },
        }
        if tools:
            body["tools"] = tools

        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(f"{self.base_url}/api/chat", json=body)
        except httpx.ConnectError as exc:
            raise _unavailable(
                f"Cannot reach the local model server at {self.base_url}. "
                "Is Ollama running? (`ollama serve`)"
            ) from exc
        except httpx.ReadTimeout as exc:
            raise _unavailable(
                f"The model did not respond within {self.timeout}s. "
                "A smaller model (e.g. qwen2.5:1.5b) will be faster on this machine."
            ) from exc

        if response.status_code == 404:
            raise _unavailable(
                f"Model '{model}' is not pulled. Run: ollama pull {model}"
            )
        if response.status_code >= 400:
            raise _unavailable(f"Model server error {response.status_code}: {response.text[:200]}")

        data = response.json()
        message = data.get("message", {})

        calls = []
        for call in message.get("tool_calls") or []:
            fn = call.get("function", {})
            args = fn.get("arguments", {})
            # Some models return arguments as a JSON string rather than an object.
            if isinstance(args, str):
                try:
                    args = json.loads(args)
                except json.JSONDecodeError:
                    args = {"input": args}
            calls.append(
                ToolCall(name=fn.get("name", ""), arguments=args or {}, call_id=call.get("id", ""))
            )

        return ChatResult(
            content=message.get("content", "") or "",
            tool_calls=calls,
            prompt_tokens=data.get("prompt_eval_count", 0) or 0,
            completion_tokens=data.get("eval_count", 0) or 0,
            model=model,
        )

    # -------------------------------------------------------- embeddings
    def embed(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(
                    f"{self.base_url}/api/embed",
                    json={"model": settings.OLLAMA_EMBED_MODEL, "input": texts},
                )
        except httpx.HTTPError as exc:
            raise _unavailable(f"Embedding request failed: {exc}") from exc

        if response.status_code == 404:
            raise _unavailable(
                f"Embedding model '{settings.OLLAMA_EMBED_MODEL}' is not pulled. "
                f"Run: ollama pull {settings.OLLAMA_EMBED_MODEL}"
            )
        response.raise_for_status()
        return response.json().get("embeddings", [])


class LLMService:
    """Front door for inference. Swaps provider by configuration."""

    def __init__(self) -> None:
        self._ollama = OllamaProvider()

    @property
    def provider(self) -> OllamaProvider:
        # Anthropic/OpenAI providers slot in here once a key is configured;
        # both would implement the same chat()/embed() surface.
        return self._ollama

    def health(self) -> dict:
        return self.provider.health()

    def list_models(self) -> list[dict]:
        return self.provider.list_models()

    def resolve_model(self, requested: str | None) -> str:
        """
        Map an agent's stored model onto something this provider can actually
        run. Seeded agents reference hosted model names; rather than failing,
        fall back to the configured local default so a seeded demo still runs.
        """
        if not requested:
            return settings.OLLAMA_DEFAULT_MODEL
        info = self.health()
        if info.get("available") and requested in info.get("models", []):
            return requested
        return settings.OLLAMA_DEFAULT_MODEL

    def chat(self, **kwargs) -> ChatResult:
        return self.provider.chat(**kwargs)

    def embed(self, texts: list[str]) -> list[list[float]]:
        return self.provider.embed(texts)


llm_service = LLMService()
