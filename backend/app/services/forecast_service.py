"""Capacity forecasting (Sprint 13).

A real, transparent projection, not a black box: it takes this platform's
actual historical daily average — real requests, tokens and cost from
`PromptExecution`/`PromptChainRun` over however many days of history
actually exist — and multiplies by each period's real day count. GPU
utilization is projected flat at its current real value, since there is no
historical utilization series to extrapolate a trend from; inventing one
would be a guess dressed up as a forecast.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.promptstudio import PromptChainRun, PromptExecution
from app.services.infrastructure_service import infrastructure_service

PERIOD_DAYS = {"Daily": 1, "Weekly": 7, "Monthly": 30, "Quarterly": 90, "Yearly": 365}


class ForecastService:
    def forecasts(self, db: Session) -> list[dict]:
        timestamps: list[datetime] = []
        total_requests = 0
        total_tokens = 0
        total_cost = 0.0

        for execution in db.scalars(select(PromptExecution)):
            timestamps.append(execution.executed_at)
            total_requests += 1
            total_tokens += execution.total_tokens
            total_cost += execution.cost

        for run in db.scalars(select(PromptChainRun)):
            timestamps.append(run.executed_at)
            total_requests += 1
            total_tokens += run.total_tokens

        if not timestamps:
            days_span = 1.0
        else:
            earliest = min(timestamps)
            now = datetime.now(UTC).replace(tzinfo=None)
            days_span = max(1.0, (now - earliest).total_seconds() / 86400)

        daily_requests = total_requests / days_span
        daily_tokens = total_tokens / days_span
        daily_cost = total_cost / days_span

        gpus = infrastructure_service.list(db)
        current_gpu_utilization = (
            round(
                sum(
                    min(100.0, (g.allocated_memory_gb / g.memory_gb) * 100) if g.memory_gb else 0.0
                    for g in gpus
                )
                / len(gpus),
                1,
            )
            if gpus
            else 0.0
        )

        results = []
        for period, days in PERIOD_DAYS.items():
            results.append(
                {
                    "forecastId": public_id("fcast"),
                    "period": period,
                    "projectedRequests": round(daily_requests * days),
                    "projectedTokens": round(daily_tokens * days),
                    "projectedCost": round(daily_cost * days, 2),
                    "projectedGpuUtilization": current_gpu_utilization,
                }
            )
        return results


forecast_service = ForecastService()
