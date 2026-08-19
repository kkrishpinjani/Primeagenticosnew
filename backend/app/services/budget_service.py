"""Budget management (Sprint 13).

A budget's name, owner, period and allocated amount are genuinely
user-entered, same as a governance policy. `spentAmount` is refreshed on
every read from the platform's real total cost (`cost_service.summary()`) —
there is no per-budget scoping dimension anywhere in this platform's data
model (no team/project field ties a request to a specific budget), so every
budget currently measures against the same real total rather than a
fabricated per-budget split. `status` is derived honestly from that real
number against the budget's real threshold.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status as http_status
from app.models.agent import public_id
from app.models.finops import Budget


def _budget_status(allocated: float, spent: float, threshold_percent: int) -> str:
    if allocated <= 0:
        return "Healthy"
    percent = (spent / allocated) * 100
    if percent >= 100:
        return "Exceeded"
    if percent >= threshold_percent:
        return "Warning"
    return "Healthy"


class BudgetService:
    def list(self, db: Session) -> list[Budget]:
        return list(db.scalars(select(Budget).order_by(Budget.created_at.desc())))

    def get(self, db: Session, budget_id: str) -> Budget:
        row = db.scalar(select(Budget).where(Budget.budget_id == budget_id))
        if not row:
            raise HTTPException(
                status_code=http_status.HTTP_404_NOT_FOUND,
                detail=f"Budget '{budget_id}' was not found",
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> Budget:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A budget needs a name."
            )
        budget = Budget(
            budget_id=public_id("budget"),
            name=payload.name.strip(),
            owner=payload.owner or created_by,
            period=payload.period or "Monthly",
            allocated_amount=payload.allocatedAmount,
            alert_threshold_percent=payload.alertThresholdPercent or 80,
        )
        db.add(budget)
        db.commit()
        db.refresh(budget)
        return budget

    def update(self, db: Session, budget_id: str, payload) -> Budget:
        budget = self.get(db, budget_id)
        if (payload.name or "").strip():
            budget.name = payload.name.strip()
        if payload.owner:
            budget.owner = payload.owner
        if payload.period:
            budget.period = payload.period
        budget.allocated_amount = payload.allocatedAmount
        budget.alert_threshold_percent = payload.alertThresholdPercent or 80
        db.commit()
        db.refresh(budget)
        return budget

    def delete(self, db: Session, budget_id: str) -> None:
        budget = self.get(db, budget_id)
        db.delete(budget)
        db.commit()

    def to_out(self, budget: Budget, real_total_spend: float) -> dict:
        spent = round(real_total_spend, 4)
        remaining = round(budget.allocated_amount - spent, 4)
        return {
            "budgetId": budget.budget_id,
            "name": budget.name,
            "owner": budget.owner,
            "period": budget.period,
            "allocatedAmount": budget.allocated_amount,
            "spentAmount": spent,
            "remainingAmount": remaining,
            "status": _budget_status(budget.allocated_amount, spent, budget.alert_threshold_percent),
            "alertThresholdPercent": budget.alert_threshold_percent,
        }


budget_service = BudgetService()
