'use client';

/**
 * AI FinOps & Cost Intelligence Center API layer (Sprint 13).
 *
 * Same class-with-singleton shape as `services/governance.ts`, built on the
 * shared `services/api` helpers.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  AgentCost,
  AgentCostResponse,
  Budget,
  BudgetResponse,
  CapacityForecast,
  CapacityForecastResponse,
  ChargebackRecord,
  ChargebackResponse,
  CostSummary,
  FinOpsDashboard,
  FinOpsReport,
  FinOpsReportResponse,
  InfrastructureUsage,
  InfrastructureUsageResponse,
  ModelCost,
  ModelCostResponse,
  OptimizationRecommendation,
  OptimizationResponse,
  TokenUsage,
  TokenUsageResponse,
} from '@/types/finops';

class FinOpsService {
  /* ========================================================== Dashboard */

  async dashboard(): Promise<FinOpsDashboard> {
    return get<FinOpsDashboard>('/finops/dashboard');
  }

  async summary(): Promise<CostSummary> {
    return get<CostSummary>('/finops/summary');
  }

  /* ======================================================= Token Analytics */

  async tokenUsage(): Promise<TokenUsage[]> {
    return (await get<TokenUsageResponse>('/finops/token-usage')).usage;
  }

  /* ===================================================== Model Cost Explorer */

  async modelCosts(): Promise<ModelCost[]> {
    return (await get<ModelCostResponse>('/finops/model-costs')).models;
  }

  /* ==================================================== Agent Cost Analytics */

  async agentCosts(): Promise<AgentCost[]> {
    return (await get<AgentCostResponse>('/finops/agent-costs')).agents;
  }

  /* =========================================================== Infrastructure */

  async infrastructure(): Promise<InfrastructureUsage[]> {
    return (await get<InfrastructureUsageResponse>('/finops/infrastructure')).infrastructure;
  }

  /* ================================================================= Budgets */

  async budgets(): Promise<Budget[]> {
    return (await get<BudgetResponse>('/finops/budgets')).budgets;
  }

  async createBudget(budget: Partial<Budget>): Promise<Budget> {
    return post<Budget>('/finops/budgets', budget);
  }

  async updateBudget(budgetId: string, budget: Partial<Budget>): Promise<Budget> {
    return put<Budget>(`/finops/budgets/${budgetId}`, budget);
  }

  async deleteBudget(budgetId: string): Promise<void> {
    await remove<void>(`/finops/budgets/${budgetId}`);
  }

  /* =============================================================== Chargeback */

  async chargebacks(): Promise<ChargebackRecord[]> {
    return (await get<ChargebackResponse>('/finops/chargebacks')).chargebacks;
  }

  /* ============================================================= Optimization */

  async recommendations(): Promise<OptimizationRecommendation[]> {
    return (await get<OptimizationResponse>('/finops/recommendations')).recommendations;
  }

  /* ========================================================= Capacity Forecast */

  async forecasts(): Promise<CapacityForecast[]> {
    return (await get<CapacityForecastResponse>('/finops/forecasts')).forecasts;
  }

  /* ==================================================================== Reports */

  async reports(): Promise<FinOpsReport[]> {
    return (await get<FinOpsReportResponse>('/finops/reports')).reports;
  }

  async generateReport(reportType: string): Promise<FinOpsReport> {
    return post<FinOpsReport>('/finops/reports', { reportType });
  }
}

const finOpsService = new FinOpsService();

export default finOpsService;
