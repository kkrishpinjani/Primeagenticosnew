"""Model cost explorer (Sprint 13) — reuses `token_usage_service`'s live
per-model aggregation (same real `PromptExecution`/`PromptChainRun` rows) and
adds `qualityScore`, sourced from that model's real `llmops.EvaluationRun`
history — the same accuracy figure LLMOps's own evaluation tab shows, not a
second, independently invented number.
"""

from __future__ import annotations

from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.llmops import EvaluationRun
from app.services.token_usage_service import token_usage_service


class ModelCostService:
    def costs(self, db: Session) -> list[dict]:
        usage = token_usage_service.usage(db)

        accuracy_by_model: dict[str, list[float]] = defaultdict(list)
        for run in db.scalars(select(EvaluationRun)):
            accuracy_by_model[run.model_id].append(run.accuracy)

        results = []
        for row in usage:
            model_id = row["usageId"].removeprefix("usage_")
            scores = accuracy_by_model.get(model_id)
            quality = round(sum(scores) / len(scores), 1) if scores else None
            results.append(
                {
                    "modelId": model_id,
                    "provider": row["provider"],
                    "model": row["model"],
                    "requests": row["requests"],
                    "totalTokens": row["totalTokens"],
                    "averageLatencyMs": row["averageLatencyMs"],
                    "totalCost": row["totalCost"],
                    "averageCostPerRequest": round(row["totalCost"] / row["requests"], 4)
                    if row["requests"]
                    else 0.0,
                    "qualityScore": quality,
                }
            )
        results.sort(key=lambda r: r["totalCost"], reverse=True)
        return results


model_cost_service = ModelCostService()
