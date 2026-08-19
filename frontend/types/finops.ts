/**
 * AI FinOps & Cost Intelligence Center domain models (Sprint 13).
 *
 * Mirrors `backend/app/schemas/finops.py` field for field. `TokenUsage`,
 * `ModelCost`, `AgentCost`, `InfrastructureUsage`, `ChargebackRecord`,
 * `OptimizationRecommendation` and `CapacityForecast` are read-only — the
 * backend derives all of them live from real request rows elsewhere in the
 * platform rather than storing a second copy, so there is no create/update/
 * delete for any of them here. Only `Budget` and `FinOpsReport` are real
 * stored, mutable resources.
 */

export type BillingPeriod = 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly' | 'Yearly';

export type BudgetStatus = 'Healthy' | 'Warning' | 'Exceeded';

export type CostCategory =
  | 'Model'
  | 'Infrastructure'
  | 'Embedding'
  | 'Storage'
  | 'Networking'
  | 'GPU'
  | 'Inference'
  | 'Training';

export type OptimizationPriority = 'Low' | 'Medium' | 'High' | 'Critical';

/* ============================================================= Cost Summary */

export interface CostSummary {
  totalCost: number;
  todayCost: number;
  monthlyCost: number;
  projectedMonthlyCost: number;
  currency: string;
  totalRequests: number;
  averageCostPerRequest: number;
}

/* ================================================================ Token Usage */

export interface TokenUsage {
  usageId: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  embeddingTokens: number;
  totalTokens: number;
  requests: number;
  totalCost: number;
  averageLatencyMs: number;
  timestamp: string;
}

/* =================================================================== Model Cost */

export interface ModelCost {
  modelId: string;
  provider: string;
  model: string;
  requests: number;
  totalTokens: number;
  averageLatencyMs: number;
  totalCost: number;
  averageCostPerRequest: number;
  qualityScore?: number;
}

/* =================================================================== Agent Cost */

export interface AgentCost {
  agentId: string;
  agentName: string;
  requests: number;
  totalCost: number;
  averageLatencyMs: number;
  averageTokens: number;
}

/* ============================================================= Infrastructure */

export interface InfrastructureUsage {
  infrastructureId: string;
  resourceType: 'CPU' | 'GPU' | 'Memory' | 'Storage';
  resourceName: string;
  utilizationPercent: number;
  cost: number;
  provider: string;
}

/* ==================================================================== Budget */

export interface Budget {
  budgetId: string;
  name: string;
  owner: string;
  period: BillingPeriod;
  allocatedAmount: number;
  spentAmount: number;
  remainingAmount: number;
  status: BudgetStatus;
  alertThresholdPercent: number;
}

/* ================================================================ Chargeback */

export interface ChargebackRecord {
  recordId: string;
  businessUnit: string;
  project: string;
  customer?: string | null;
  requests: number;
  tokens: number;
  cost: number;
  period: BillingPeriod;
}

/* =========================================================== Optimization */

export interface OptimizationRecommendation {
  recommendationId: string;
  title: string;
  description: string;
  priority: OptimizationPriority;
  estimatedMonthlySavings: number;
  category: CostCategory;
}

/* ============================================================= Capacity Forecast */

export interface CapacityForecast {
  forecastId: string;
  period: BillingPeriod;
  projectedRequests: number;
  projectedTokens: number;
  projectedCost: number;
  projectedGpuUtilization: number;
}

/* ================================================================= FinOps Report */

export interface FinOpsReport {
  reportId: string;
  title: string;
  reportType: string;
  generatedBy: string;
  generatedAt: string;
  summary: string;
}

/* ===================================================================== Dashboard */

export interface FinOpsDashboard {
  totalSpend: number;
  monthlySpend: number;
  projectedSpend: number;
  tokenUsage: number;
  requests: number;
  activeBudgets: number;
  optimizationOpportunities: number;
  infrastructureCost: number;
}

/* ================================================================== API responses */

export interface TokenUsageResponse {
  usage: TokenUsage[];
}

export interface ModelCostResponse {
  models: ModelCost[];
}

export interface AgentCostResponse {
  agents: AgentCost[];
}

export interface InfrastructureUsageResponse {
  infrastructure: InfrastructureUsage[];
}

export interface BudgetResponse {
  budgets: Budget[];
}

export interface ChargebackResponse {
  chargebacks: ChargebackRecord[];
}

export interface OptimizationResponse {
  recommendations: OptimizationRecommendation[];
}

export interface CapacityForecastResponse {
  forecasts: CapacityForecast[];
}

export interface FinOpsReportResponse {
  reports: FinOpsReport[];
}
