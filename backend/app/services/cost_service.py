"""Executive cost summary (Sprint 13) — real totals from real request rows.

`projectedMonthlyCost` uses the standard FinOps "month-to-date run rate"
method (Azure Cost Management, AWS Cost Explorer use the same approach):
month-to-date spend divided by days elapsed so far, multiplied by the
month's real total day count. On day 1 of a month this is necessarily noisy
(a single day's spend extrapolated across 30) — that is an honest property
of the method, not a bug, and matches how those real products behave too.
"""

from __future__ import annotations

import calendar
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.promptstudio import PromptChainRun, PromptExecution


class CostService:
    def summary(self, db: Session) -> dict:
        now = datetime.now(UTC).replace(tzinfo=None)
        today = now.date()
        month_start = today.replace(day=1)

        total_cost = 0.0
        today_cost = 0.0
        monthly_cost = 0.0
        total_requests = 0

        for execution in db.scalars(select(PromptExecution)):
            total_cost += execution.cost
            total_requests += 1
            if execution.executed_at.date() == today:
                today_cost += execution.cost
            if execution.executed_at.date() >= month_start:
                monthly_cost += execution.cost

        for run in db.scalars(select(PromptChainRun)):
            total_requests += 1

        days_elapsed = max(1, (today - month_start).days + 1)
        days_in_month = calendar.monthrange(today.year, today.month)[1]
        projected_monthly_cost = round((monthly_cost / days_elapsed) * days_in_month, 4)

        return {
            "totalCost": round(total_cost, 4),
            "todayCost": round(today_cost, 4),
            "monthlyCost": round(monthly_cost, 4),
            "projectedMonthlyCost": projected_monthly_cost,
            "currency": "USD",
            "totalRequests": total_requests,
            "averageCostPerRequest": round(total_cost / total_requests, 6) if total_requests else 0.0,
        }


cost_service = CostService()
