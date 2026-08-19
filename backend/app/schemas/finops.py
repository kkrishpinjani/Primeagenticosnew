"""AI FinOps & Cost Intelligence schemas — the Sprint 13 wire contract.

Mirrors `frontend/types/finops.ts` field for field, same convention as
`app/schemas/governance.py`.
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

BillingPeriod = Literal["Daily", "Weekly", "Monthly", "Quarterly", "Yearly"]
BudgetStatus = Literal["Healthy", "Warning", "Exceeded"]
CostCategory = Literal[
    "Model", "Infrastructure", "Embedding", "Storage", "Networking", "GPU", "Inference", "Training"
]
OptimizationPriority = Literal["Low", "Medium", "High", "Critical"]


# ------------------------------------------------------------------- Summary
class CostSummaryOut(BaseModel):
    totalCost: float
    todayCost: float
    monthlyCost: float
    projectedMonthlyCost: float
    currency: str = "USD"
    totalRequests: int
    averageCostPerRequest: float


# ---------------------------------------------------------------- Token Usage
class TokenUsageOut(BaseModel):
    usageId: str
    provider: str
    model: str
    promptTokens: int
    completionTokens: int
    cachedTokens: int
    embeddingTokens: int
    totalTokens: int
    requests: int
    totalCost: float
    averageLatencyMs: int
    timestamp: datetime


# ------------------------------------------------------------------ ModelCost
class ModelCostOut(BaseModel):
    modelId: str
    provider: str
    model: str
    requests: int
    totalTokens: int
    averageLatencyMs: int
    totalCost: float
    averageCostPerRequest: float
    qualityScore: float | None = None


# ------------------------------------------------------------------ AgentCost
class AgentCostOut(BaseModel):
    agentId: str
    agentName: str
    requests: int
    totalCost: float
    averageLatencyMs: int
    averageTokens: int


# ------------------------------------------------------------ Infrastructure
ResourceType = Literal["CPU", "GPU", "Memory", "Storage"]


class InfrastructureUsageOut(BaseModel):
    infrastructureId: str
    resourceType: ResourceType
    resourceName: str
    utilizationPercent: float
    cost: float
    provider: str


# ------------------------------------------------------------------- Budget
class BudgetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    budgetId: str
    name: str
    owner: str
    period: BillingPeriod = "Monthly"
    allocatedAmount: float
    spentAmount: float
    remainingAmount: float
    status: BudgetStatus
    alertThresholdPercent: int = 80


class BudgetRequest(BaseModel):
    name: str = Field(default="", max_length=200)
    owner: str = ""
    period: BillingPeriod = "Monthly"
    allocatedAmount: float = Field(default=0.0, ge=0)
    alertThresholdPercent: int = Field(default=80, ge=1, le=100)


# ---------------------------------------------------------------- Chargeback
class ChargebackRecordOut(BaseModel):
    recordId: str
    businessUnit: str
    project: str
    customer: str | None = None
    requests: int
    tokens: int
    cost: float
    period: BillingPeriod = "Monthly"


# ------------------------------------------------------------- Optimization
class OptimizationRecommendationOut(BaseModel):
    recommendationId: str
    title: str
    description: str
    priority: OptimizationPriority
    estimatedMonthlySavings: float
    category: CostCategory


# --------------------------------------------------------------- Forecast
class CapacityForecastOut(BaseModel):
    forecastId: str
    period: BillingPeriod
    projectedRequests: int
    projectedTokens: int
    projectedCost: float
    projectedGpuUtilization: float


# ----------------------------------------------------------------- Report
class FinOpsReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    reportId: str
    title: str
    reportType: str
    generatedBy: str
    generatedAt: datetime
    summary: str


class FinOpsReportRequest(BaseModel):
    reportType: str = "Executive AI Spend Report"


# ---------------------------------------------------------------- Dashboard
class FinOpsDashboardOut(BaseModel):
    totalSpend: float
    monthlySpend: float
    projectedSpend: float
    tokenUsage: int
    requests: int
    activeBudgets: int
    optimizationOpportunities: int
    infrastructureCost: float


# ------------------------------------------------------------- API responses
class TokenUsageResponse(BaseModel):
    usage: list[TokenUsageOut]


class ModelCostResponse(BaseModel):
    models: list[ModelCostOut]


class AgentCostResponse(BaseModel):
    agents: list[AgentCostOut]


class InfrastructureUsageResponse(BaseModel):
    infrastructure: list[InfrastructureUsageOut]


class BudgetResponse(BaseModel):
    budgets: list[BudgetOut]


class ChargebackResponse(BaseModel):
    chargebacks: list[ChargebackRecordOut]


class OptimizationResponse(BaseModel):
    recommendations: list[OptimizationRecommendationOut]


class CapacityForecastResponse(BaseModel):
    forecasts: list[CapacityForecastOut]


class FinOpsReportResponse(BaseModel):
    reports: list[FinOpsReportOut]
