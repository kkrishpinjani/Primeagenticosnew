"""AI Prompt Optimizer (Sprint 9).

A real optimization pass, not a fabricated percentage: the model rewrites
its own prompt for concision, and both the original and rewritten text are
tokenized by that same model (`prompt_eval_count` from a real Ollama call
each), so `estimatedSavings` is a measured difference, not invented. A
negative savings figure is reported honestly rather than clamped to look
like a win.

`scoreBefore`/`scoreAfter` are a documented, deterministic text-quality
heuristic — see `_score` — computed from the real text (sentence length,
filler-phrase density). It is real and reproducible, but it is a style
heuristic, not a semantic-quality judgement; that distinction is the same
one `evaluation_service` draws around its own scoring.
"""

from __future__ import annotations

import logging
import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.promptstudio import Prompt, PromptOptimization
from app.services.event_bus import event_bus
from app.services.model_registry_service import model_registry_service
from app.services.prompt_execution_service import call_ollama

log = logging.getLogger(__name__)

_FILLER_PATTERNS = [
    r"\bplease\s+kindly\b",
    r"\bin order to\b",
    r"\bas (mentioned|noted) (before|above|previously)\b",
    r"\bit is (important|worth noting) that\b",
    r"\bvery\s+very\b",
    r"\bjust\s+simply\b",
    r"\bat this point in time\b",
]

REWRITE_INSTRUCTION = (
    "Rewrite the following prompt to be more concise and clear while preserving "
    "every instruction and its meaning exactly. Remove redundant or filler wording. "
    "Return ONLY the rewritten prompt text — no explanation, no preamble, no quotes.\n\n"
    "---\n{content}\n---"
)


def _score(text: str) -> float:
    """Deterministic 0-100 text-quality heuristic — real, computed from the
    actual text, not a live judgement. Rewards concision, penalises filler
    phrasing and long run-on sentences."""
    words = text.split()
    if not words:
        return 0.0
    sentences = [s for s in re.split(r"[.!?]+", text) if s.strip()]
    avg_sentence_len = len(words) / max(len(sentences), 1)
    filler_hits = sum(len(re.findall(p, text, re.IGNORECASE)) for p in _FILLER_PATTERNS)
    filler_penalty = min(filler_hits * 8, 40)
    length_penalty = max(0.0, (avg_sentence_len - 22) * 1.5)
    score = 100.0 - filler_penalty - length_penalty
    return round(max(0.0, min(100.0, score)), 1)


class PromptOptimizerService:
    def optimize(self, db: Session, prompt_id: str) -> PromptOptimization:
        prompt = db.scalar(select(Prompt).where(Prompt.prompt_id == prompt_id))
        if not prompt:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Prompt '{prompt_id}' was not found"
            )
        if not prompt.content.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Prompt '{prompt.name}' has no content to optimize.",
            )

        candidates = [m for m in model_registry_service.list(db) if m.owner == "local-ollama"]
        if not candidates:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "No local Ollama model is available to run the optimizer. "
                    "Register one in the LLMOps Model Registry first."
                ),
            )
        model = candidates[0]

        # `num_predict=1` keeps this cheap — it's only used to read the real
        # tokenizer's `prompt_eval_count` for the input, not to generate.
        original_tokens = int(call_ollama(model.name, prompt.content, num_predict=1).get("prompt_eval_count") or 0)

        rewrite = call_ollama(
            model.name, REWRITE_INSTRUCTION.format(content=prompt.content), num_predict=1024
        )
        optimized_text = (rewrite.get("response") or "").strip() or prompt.content

        optimized_tokens = int(call_ollama(model.name, optimized_text, num_predict=1).get("prompt_eval_count") or 0)

        savings = (
            round(((original_tokens - optimized_tokens) / original_tokens) * 100, 1)
            if original_tokens
            else 0.0
        )
        score_before = _score(prompt.content)
        score_after = _score(optimized_text)

        if savings > 0:
            recommendation = (
                f"'{model.name}' rewrite reduces the prompt from {original_tokens} to "
                f"{optimized_tokens} tokens ({savings}% savings)."
            )
        elif savings < 0:
            recommendation = (
                f"The model's rewrite is {abs(savings)}% longer than the original — "
                "review before adopting; the original may already be efficient."
            )
        else:
            recommendation = "The rewrite is token-neutral; review the wording change for clarity."

        optimization = PromptOptimization(
            optimization_id=public_id("popt"),
            prompt_id=prompt.prompt_id,
            model_id=model.model_id,
            original_tokens=original_tokens,
            optimized_tokens=optimized_tokens,
            estimated_savings=savings,
            score_before=score_before,
            score_after=score_after,
            recommendation=recommendation,
            optimized_content=optimized_text,
        )
        db.add(optimization)
        db.commit()
        db.refresh(optimization)
        event_bus.publish(
            f"Optimized '{prompt.name}' — {savings}% token savings",
            channel="platform", source="promptstudio",
            meta={"optimizationId": optimization.optimization_id},
        )
        return optimization

    def to_out(self, optimization: PromptOptimization) -> dict:
        return {
            "optimizationId": optimization.optimization_id,
            "promptId": optimization.prompt_id,
            "originalTokens": optimization.original_tokens,
            "optimizedTokens": optimization.optimized_tokens,
            "estimatedSavings": optimization.estimated_savings,
            "scoreBefore": optimization.score_before,
            "scoreAfter": optimization.score_after,
            "recommendation": optimization.recommendation,
            "optimizedContent": optimization.optimized_content,
        }


prompt_optimizer_service = PromptOptimizerService()
