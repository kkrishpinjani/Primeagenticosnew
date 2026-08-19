"""FinOps reports (Sprint 13). `summary` is computed live from real cost,
budget, and optimization data at generation time — same discipline as
`governance_report_service`."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.finops import Budget, FinOpsReport
from app.services.cost_service import cost_service
from app.services.optimization_service import optimization_service
from app.services.token_usage_service import token_usage_service

REPORT_TYPES = [
    "Executive AI Spend Report",
    "Provider Cost Report",
    "Model Cost Analysis",
    "Token Consumption Report",
    "Infrastructure Cost Report",
    "Budget Variance Report",
    "Chargeback Report",
    "Optimization Savings Report",
    "Capacity Forecast Report",
    "Monthly AI Financial Report",
]


class FinOpsReportService:
    def list(self, db: Session) -> list[FinOpsReport]:
        return list(db.scalars(select(FinOpsReport).order_by(FinOpsReport.generated_at.desc())))

    def get(self, db: Session, report_id: str) -> FinOpsReport:
        row = db.scalar(select(FinOpsReport).where(FinOpsReport.report_id == report_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Report '{report_id}' was not found"
            )
        return row

    def generate(self, db: Session, report_type: str, generated_by: str = "system") -> FinOpsReport:
        if report_type not in REPORT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown report type '{report_type}'.",
            )

        summary_data = cost_service.summary(db)
        budgets = list(db.scalars(select(Budget)))
        recommendations = optimization_service.recommendations(db)
        total_savings = sum(r["estimatedMonthlySavings"] for r in recommendations)
        usage = token_usage_service.usage(db)
        total_tokens = sum(r["totalTokens"] for r in usage)

        summary = (
            f"${summary_data['totalCost']:.2f} total spend across {summary_data['totalRequests']} "
            f"request(s), ${summary_data['monthlyCost']:.2f} this month "
            f"(projected ${summary_data['projectedMonthlyCost']:.2f}), "
            f"{total_tokens:,} tokens consumed across {len(usage)} model(s), "
            f"{len(budgets)} budget(s) tracked, "
            f"${total_savings:.2f}/month in identified optimization opportunities."
        )

        report = FinOpsReport(
            report_id=public_id("finrpt"),
            title=report_type,
            report_type=report_type,
            summary=summary,
            generated_by=generated_by,
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        return report


finops_report_service = FinOpsReportService()
