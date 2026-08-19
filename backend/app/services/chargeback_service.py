"""Chargeback / showback (Sprint 13).

This platform has no real "business unit" or "customer" dimension anywhere
in its data model, so rather than inventing organizational units that don't
exist, each real model's own `provider` (OpenAI, Anthropic, Alibaba, ...) — a
genuine, real field already on every registered model — stands in as the
business unit being charged back, and the model's name as the project. The
requests, tokens and cost are the same real numbers `token_usage_service`
already aggregates — grouped one level further, not recomputed.
"""

from __future__ import annotations

from app.models.agent import public_id
from app.services.token_usage_service import token_usage_service


class ChargebackService:
    def chargebacks(self, db) -> list[dict]:
        usage = token_usage_service.usage(db)
        results = []
        for row in usage:
            results.append(
                {
                    "recordId": public_id("chg"),
                    "businessUnit": row["provider"] or "Unattributed",
                    "project": row["model"],
                    "customer": None,
                    "requests": row["requests"],
                    "tokens": row["totalTokens"],
                    "cost": row["totalCost"],
                    "period": "Monthly",
                }
            )
        return results


chargeback_service = ChargebackService()
