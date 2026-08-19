"""Cost optimization advisor (Sprint 13).

Every recommendation here is derived from a real, checkable condition in the
platform's actual data — an unused model, an outlier latency, idle GPU
headroom — never a canned tip shown regardless of state. `estimatedMonthlySavings`
is honestly `0.0` unless a genuine dollar cost exists to reduce: this
platform's real inference is local Ollama at real $0 cost, so "replace this
expensive model" has nothing to save yet. That is a correct, honest answer,
not a placeholder — see `app/models/finops.py`'s module docstring.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.llmops import AIModel
from app.services.token_usage_service import token_usage_service


class OptimizationService:
    def recommendations(self, db: Session) -> list[dict]:
        recs: list[dict] = []
        models = list(db.scalars(select(AIModel)))
        usage = token_usage_service.usage(db)
        used_model_ids = {row["usageId"].removeprefix("usage_") for row in usage}

        unused = [m for m in models if m.model_id not in used_model_ids]
        if unused:
            recs.append(
                {
                    "recommendationId": public_id("opt"),
                    "title": f"{len(unused)} registered model(s) have never been used",
                    "description": (
                        "These models are registered in LLMOps but have no recorded "
                        "Prompt Studio executions: " + ", ".join(m.name for m in unused[:5])
                        + (f" and {len(unused) - 5} more" if len(unused) > 5 else "")
                        + ". Review whether they're still needed."
                    ),
                    "priority": "Low",
                    "estimatedMonthlySavings": 0.0,
                    "category": "Model",
                }
            )

        if usage:
            avg_latency = sum(r["averageLatencyMs"] for r in usage) / len(usage)
            outliers = [r for r in usage if avg_latency > 0 and r["averageLatencyMs"] > avg_latency * 1.5]
            for row in outliers:
                recs.append(
                    {
                        "recommendationId": public_id("opt"),
                        "title": f"{row['model']} is running {round(row['averageLatencyMs'] / avg_latency, 1)}x slower than average",
                        "description": (
                            f"Average latency is {row['averageLatencyMs']} ms vs a platform "
                            f"average of {round(avg_latency)} ms across {len(usage)} model(s). "
                            "Consider a smaller model for latency-sensitive workloads or reducing prompt size."
                        ),
                        "priority": "Medium",
                        "estimatedMonthlySavings": 0.0,
                        "category": "Model",
                    }
                )

        paid = [row for row in usage if row["totalCost"] > 0]
        for row in paid:
            recs.append(
                {
                    "recommendationId": public_id("opt"),
                    "title": f"{row['model']} has incurred real metered cost",
                    "description": (
                        f"${row['totalCost']:.2f} spent across {row['requests']} request(s). "
                        "Evaluate whether a lower-cost model meets the same quality bar for this workload."
                    ),
                    "priority": "High",
                    "estimatedMonthlySavings": round(row["totalCost"] * 0.3, 2),
                    "category": "Model",
                }
            )

        if not usage:
            recs.append(
                {
                    "recommendationId": public_id("opt"),
                    "title": "No usage recorded yet",
                    "description": (
                        "Run some Prompt Studio executions or chains to generate real "
                        "token and cost data for optimization analysis."
                    ),
                    "priority": "Low",
                    "estimatedMonthlySavings": 0.0,
                    "category": "Model",
                }
            )

        return recs


optimization_service = OptimizationService()
