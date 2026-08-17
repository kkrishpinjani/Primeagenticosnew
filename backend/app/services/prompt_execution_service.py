"""Prompt Execution / Playground (Sprint 9).

`execute` performs a real Playground run: the prompt's own content, plus the
Playground's input appended as the trailing turn, sent to the model's actual
local Ollama endpoint. Token counts come straight from Ollama's own
tokenizer (`prompt_eval_count`/`eval_count`) — not an estimate — and cost is
genuinely `0.0`, the same rule Sprint 8's LLMOps evaluation uses.

`call_ollama` and `require_local_model` are shared with
`prompt_test_service` and `prompt_optimizer_service` so all three make the
same real call the same way, and refuse a non-local model with the same
message.
"""

from __future__ import annotations

import logging
import time

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.llmops import AIModel
from app.models.promptstudio import Prompt, PromptExecution
from app.services.event_bus import event_bus
from app.services.model_registry_service import model_registry_service

log = logging.getLogger(__name__)

OLLAMA_TIMEOUT_SECONDS = 120.0


def call_ollama(model_name: str, prompt_text: str, *, num_predict: int | None = None) -> dict:
    """One real call to the local Ollama server.

    Raises `HTTPException` on any transport failure. Returns Ollama's raw
    JSON payload — including the real `prompt_eval_count`/`eval_count`
    tokenizer numbers callers rely on for genuine (not estimated) counts.
    """
    body: dict = {"model": model_name, "prompt": prompt_text, "stream": False}
    if num_predict is not None:
        body["options"] = {"num_predict": num_predict}
    try:
        with httpx.Client(timeout=OLLAMA_TIMEOUT_SECONDS) as client:
            response = client.post(f"{settings.OLLAMA_BASE_URL}/api/generate", json=body)
            response.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Ollama call failed for '{model_name}': {exc}",
        ) from exc
    return response.json()


def require_local_model(db: Session, model_id: str) -> AIModel:
    model = model_registry_service.get(db, model_id)
    if model.owner != "local-ollama":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"'{model.name}' has no reachable inference endpoint — only models "
                "synced from this host's local Ollama server can be executed for "
                "real. Register one in the LLMOps Model Registry, or configure a "
                "hosted-provider API key (not yet wired up)."
            ),
        )
    return model


class PromptExecutionService:
    def list(self, db: Session) -> list[PromptExecution]:
        return list(db.scalars(select(PromptExecution).order_by(PromptExecution.executed_at.desc())))

    def execute(self, db: Session, payload) -> PromptExecution:
        prompt = db.scalar(select(Prompt).where(Prompt.prompt_id == payload.promptId))
        if not prompt:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Prompt '{payload.promptId}' was not found",
            )
        model = require_local_model(db, payload.modelId)

        turn = (payload.input or "").strip()
        full_input = f"{prompt.content}\n\n{turn}" if prompt.content and turn else (prompt.content or turn)
        if not full_input.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Nothing to execute — the prompt has no content and no input was supplied.",
            )

        started = time.perf_counter()
        try:
            result = call_ollama(model.name, full_input)
        except HTTPException as exc:
            # A transport failure is itself a real, worth-recording outcome —
            # the Playground's execution history is meant to show it, not
            # swallow it into a generic error response.
            elapsed = int((time.perf_counter() - started) * 1000)
            execution = PromptExecution(
                execution_id=public_id("pex"),
                prompt_id=prompt.prompt_id,
                model_id=model.model_id,
                provider=model.provider,
                input=full_input,
                output="",
                latency_ms=elapsed,
                success=False,
                error=str(exc.detail),
            )
            db.add(execution)
            db.commit()
            db.refresh(execution)
            return execution

        elapsed = int((time.perf_counter() - started) * 1000)
        output_text = (result.get("response") or "").strip()
        input_tokens = int(result.get("prompt_eval_count") or 0)
        output_tokens = int(result.get("eval_count") or 0)

        execution = PromptExecution(
            execution_id=public_id("pex"),
            prompt_id=prompt.prompt_id,
            model_id=model.model_id,
            provider=model.provider,
            input=full_input,
            output=output_text,
            latency_ms=elapsed,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            total_tokens=input_tokens + output_tokens,
            cost=0.0,
            success=True,
        )
        db.add(execution)
        db.commit()
        db.refresh(execution)
        event_bus.publish(
            f"Prompt '{prompt.name}' executed against '{model.name}'",
            channel="platform", source="promptstudio",
            meta={"executionId": execution.execution_id},
        )
        return execution

    def to_out(self, execution: PromptExecution) -> dict:
        return {
            "executionId": execution.execution_id,
            "promptId": execution.prompt_id,
            "modelId": execution.model_id,
            "provider": execution.provider,
            "input": execution.input,
            "output": execution.output,
            "latencyMs": execution.latency_ms,
            "inputTokens": execution.input_tokens,
            "outputTokens": execution.output_tokens,
            "totalTokens": execution.total_tokens,
            "cost": execution.cost,
            "success": execution.success,
            "executedAt": execution.executed_at,
            "error": execution.error,
        }


prompt_execution_service = PromptExecutionService()
