"""AI FinOps & Cost Intelligence Center endpoints (Sprint 13).

Everything lives under `/api/v1/finops/*`, matching the paths
`frontend/services/finops.ts` calls. Same read/write split as every prior
sprint: any signed-in user can read; only an administrator can create,
change, or generate.
"""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response

from app.schemas.finops import BudgetRequest, FinOpsReportRequest
from app.services.agent_cost_service import agent_cost_service
from app.services.budget_service import budget_service
from app.services.chargeback_service import chargeback_service
from app.services.cost_service import cost_service
from app.services.finops_report_service import finops_report_service
from app.services.forecast_service import forecast_service
from app.services.infrastructure_service import infrastructure_service
from app.services.model_cost_service import model_cost_service
from app.services.optimization_service import optimization_service
from app.services.token_usage_service import token_usage_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class FinOpsView(ServiceView):
    """Read access for any signed-in user; the write routes add `IsAdmin`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"


class AdminFinOpsView(FinOpsView):
    permission_classes = [IsAdmin]


def report_out(report) -> dict:
    return {
        "reportId": report.report_id,
        "title": report.title,
        "reportType": report.report_type,
        "generatedAt": report.generated_at,
        "generatedBy": report.generated_by,
        "summary": report.summary,
    }


# ==================================================================== Dashboard
class FinOpsDashboardView(FinOpsView):
    def get(self, request):
        db = self.db
        summary = cost_service.summary(db)
        usage = token_usage_service.usage(db)
        budgets = budget_service.list(db)
        recommendations = optimization_service.recommendations(db)
        infrastructure = infrastructure_service.costs(db)

        return Response(
            {
                "totalSpend": summary["totalCost"],
                "monthlySpend": summary["monthlyCost"],
                "projectedSpend": summary["projectedMonthlyCost"],
                "tokenUsage": sum(r["totalTokens"] for r in usage),
                "requests": summary["totalRequests"],
                "activeBudgets": len(budgets),
                "optimizationOpportunities": len(recommendations),
                "infrastructureCost": sum(r["cost"] for r in infrastructure),
            }
        )


class CostSummaryView(FinOpsView):
    def get(self, request):
        return Response(cost_service.summary(self.db))


# ================================================================= Token Usage
class TokenUsageView(FinOpsView):
    def get(self, request):
        return Response({"usage": token_usage_service.usage(self.db)})


# =============================================================== Model Costs
class ModelCostView(FinOpsView):
    def get(self, request):
        return Response({"models": model_cost_service.costs(self.db)})


# =============================================================== Agent Costs
class AgentCostView(FinOpsView):
    def get(self, request):
        return Response({"agents": agent_cost_service.costs(self.db)})


# =============================================================== Infrastructure
class InfrastructureCostView(FinOpsView):
    def get(self, request):
        return Response({"infrastructure": infrastructure_service.costs(self.db)})


# ======================================================================= Budgets
class BudgetListView(FinOpsView):
    def get(self, request):
        db = self.db
        real_spend = cost_service.summary(db)["totalCost"]
        return Response(
            {"budgets": [budget_service.to_out(b, real_spend) for b in budget_service.list(db)]}
        )

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        db = self.db
        budget = budget_service.create(db, parse(BudgetRequest, request), self.actor)
        real_spend = cost_service.summary(db)["totalCost"]
        return Response(budget_service.to_out(budget, real_spend), status=status.HTTP_201_CREATED)


class BudgetDetailView(AdminFinOpsView):
    def put(self, request, budget_id):
        db = self.db
        budget = budget_service.update(db, budget_id, parse(BudgetRequest, request))
        real_spend = cost_service.summary(db)["totalCost"]
        return Response(budget_service.to_out(budget, real_spend))

    patch = put

    def delete(self, request, budget_id):
        budget_service.delete(self.db, budget_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ==================================================================== Chargeback
class ChargebackListView(FinOpsView):
    def get(self, request):
        return Response({"chargebacks": chargeback_service.chargebacks(self.db)})


# =================================================================== Optimization
class OptimizationListView(FinOpsView):
    def get(self, request):
        return Response({"recommendations": optimization_service.recommendations(self.db)})


# ======================================================================= Forecast
class CapacityForecastView(FinOpsView):
    def get(self, request):
        return Response({"forecasts": forecast_service.forecasts(self.db)})


# ========================================================================= Reports
class FinOpsReportListView(FinOpsView):
    def get(self, request):
        return Response({"reports": [report_out(r) for r in finops_report_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        payload = parse(FinOpsReportRequest, request)
        report = finops_report_service.generate(self.db, payload.reportType, self.actor)
        return Response(report_out(report), status=status.HTTP_201_CREATED)


class FinOpsReportDetailView(FinOpsView):
    def get(self, request, report_id):
        return Response(report_out(finops_report_service.get(self.db, report_id)))


def _forbidden() -> Response:
    return Response(
        {"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN
    )
