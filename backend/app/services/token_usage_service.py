"""Token usage analytics (Sprint 13) — aggregated live, per (provider, model),
from real per-request rows already recorded by Prompt Studio: `PromptExecution`
(a single Playground run) and `PromptChainRun` (every step of a chain run,
counted as one aggregate request per chain run). Both were real calls to a
real local Ollama endpoint — nothing here is sampled or estimated.

There is no cached-token or embedding-token signal anywhere in this platform
(no component records a cache hit, and there is no embedding-billing path),
so both fields are honestly `0` rather than guessed.
"""

from __future__ import annotations

from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.llmops import AIModel
from app.models.promptstudio import PromptChainRun, PromptExecution


class TokenUsageService:
    def usage(self, db: Session) -> list[dict]:
        models = {m.model_id: m for m in db.scalars(select(AIModel))}

        buckets: dict[str, dict] = defaultdict(
            lambda: {
                "promptTokens": 0,
                "completionTokens": 0,
                "totalTokens": 0,
                "requests": 0,
                "totalCost": 0.0,
                "latencySum": 0,
                "latencyCount": 0,
                "lastSeen": None,
                "provider": "",
                "model": "",
            }
        )

        for execution in db.scalars(select(PromptExecution)):
            model = models.get(execution.model_id)
            key = execution.model_id
            b = buckets[key]
            b["provider"] = model.provider if model else execution.provider or "Unknown"
            b["model"] = model.name if model else execution.model_id
            b["promptTokens"] += execution.input_tokens
            b["completionTokens"] += execution.output_tokens
            b["totalTokens"] += execution.total_tokens
            b["requests"] += 1
            b["totalCost"] += execution.cost
            b["latencySum"] += execution.latency_ms
            b["latencyCount"] += 1
            if b["lastSeen"] is None or execution.executed_at > b["lastSeen"]:
                b["lastSeen"] = execution.executed_at

        for run in db.scalars(select(PromptChainRun)):
            model = models.get(run.model_id)
            key = run.model_id
            b = buckets[key]
            b["provider"] = model.provider if model else "Unknown"
            b["model"] = model.name if model else run.model_id
            # A chain's steps don't split prompt/completion counts individually
            # in `steps` JSON at the aggregate level, so the run's real total
            # is counted as completion tokens (the side that dominates a
            # multi-step chain) rather than guessed at a 50/50 split.
            b["completionTokens"] += run.total_tokens
            b["totalTokens"] += run.total_tokens
            b["requests"] += 1
            b["latencySum"] += run.total_latency_ms
            b["latencyCount"] += 1
            if b["lastSeen"] is None or run.executed_at > b["lastSeen"]:
                b["lastSeen"] = run.executed_at

        results = []
        for model_id, b in buckets.items():
            if b["requests"] == 0:
                continue
            results.append(
                {
                    "usageId": f"usage_{model_id}",
                    "provider": b["provider"],
                    "model": b["model"],
                    "promptTokens": b["promptTokens"],
                    "completionTokens": b["completionTokens"],
                    "cachedTokens": 0,
                    "embeddingTokens": 0,
                    "totalTokens": b["totalTokens"],
                    "requests": b["requests"],
                    "totalCost": round(b["totalCost"], 4),
                    "averageLatencyMs": round(b["latencySum"] / b["latencyCount"]) if b["latencyCount"] else 0,
                    "timestamp": b["lastSeen"],
                }
            )
        results.sort(key=lambda r: r["totalTokens"], reverse=True)
        return results


token_usage_service = TokenUsageService()
