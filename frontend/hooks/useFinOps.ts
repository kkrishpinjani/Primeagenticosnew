'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import finOpsService from '@/services/finops';

import type {
  AgentCost,
  Budget,
  CapacityForecast,
  ChargebackRecord,
  CostSummary,
  FinOpsDashboard,
  FinOpsReport,
  InfrastructureUsage,
  ModelCost,
  OptimizationRecommendation,
  TokenUsage,
} from '@/types/finops';

export interface UseFinOpsResult {
  dashboard: FinOpsDashboard | null;
  summary: CostSummary | null;
  tokenUsage: TokenUsage[];
  modelCosts: ModelCost[];
  agentCosts: AgentCost[];
  infrastructure: InfrastructureUsage[];
  budgets: Budget[];
  chargebacks: ChargebackRecord[];
  recommendations: OptimizationRecommendation[];
  forecasts: CapacityForecast[];
  reports: FinOpsReport[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;

  refresh(): Promise<void>;
  createBudget(budget: Partial<Budget>): Promise<void>;
  updateBudget(budgetId: string, budget: Partial<Budget>): Promise<void>;
  deleteBudget(budgetId: string): Promise<void>;
  generateReport(reportType: string): Promise<void>;
}

export function useFinOps(): UseFinOpsResult {
  const [dashboard, setDashboard] = useState<FinOpsDashboard | null>(null);
  const [summary, setSummary] = useState<CostSummary | null>(null);
  const [tokenUsage, setTokenUsage] = useState<TokenUsage[]>([]);
  const [modelCosts, setModelCosts] = useState<ModelCost[]>([]);
  const [agentCosts, setAgentCosts] = useState<AgentCost[]>([]);
  const [infrastructure, setInfrastructure] = useState<InfrastructureUsage[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [chargebacks, setChargebacks] = useState<ChargebackRecord[]>([]);
  const [recommendations, setRecommendations] = useState<OptimizationRecommendation[]>([]);
  const [forecasts, setForecasts] = useState<CapacityForecast[]>([]);
  const [reports, setReports] = useState<FinOpsReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the first load should blank the whole page — a mutation's own
  // post-write `refresh()` must not unmount every tab's local state. See
  // the identical fix in `useGovernance.ts` / `usePromptStudio.ts`.
  const loadedOnce = useRef(false);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setRefreshing(true);
      setError(null);

      const [
        dashboard,
        summary,
        tokenUsage,
        modelCosts,
        agentCosts,
        infrastructure,
        budgets,
        chargebacks,
        recommendations,
        forecasts,
        reports,
      ] = await Promise.all([
        finOpsService.dashboard(),
        finOpsService.summary(),
        finOpsService.tokenUsage(),
        finOpsService.modelCosts(),
        finOpsService.agentCosts(),
        finOpsService.infrastructure(),
        finOpsService.budgets(),
        finOpsService.chargebacks(),
        finOpsService.recommendations(),
        finOpsService.forecasts(),
        finOpsService.reports(),
      ]);

      setDashboard(dashboard);
      setSummary(summary);
      setTokenUsage(tokenUsage);
      setModelCosts(modelCosts);
      setAgentCosts(agentCosts);
      setInfrastructure(infrastructure);
      setBudgets(budgets);
      setChargebacks(chargebacks);
      setRecommendations(recommendations);
      setForecasts(forecasts);
      setReports(reports);
    } catch (err) {
      console.error(err);
      setError('Unable to load FinOps data.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createBudget = useCallback(
    async (budget: Partial<Budget>) => {
      await finOpsService.createBudget(budget);
      await refresh();
    },
    [refresh],
  );

  const updateBudget = useCallback(
    async (budgetId: string, budget: Partial<Budget>) => {
      await finOpsService.updateBudget(budgetId, budget);
      await refresh();
    },
    [refresh],
  );

  const deleteBudget = useCallback(
    async (budgetId: string) => {
      await finOpsService.deleteBudget(budgetId);
      await refresh();
    },
    [refresh],
  );

  const generateReport = useCallback(
    async (reportType: string) => {
      await finOpsService.generateReport(reportType);
      await refresh();
    },
    [refresh],
  );

  return {
    dashboard,
    summary,
    tokenUsage,
    modelCosts,
    agentCosts,
    infrastructure,
    budgets,
    chargebacks,
    recommendations,
    forecasts,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    createBudget,
    updateBudget,
    deleteBudget,
    generateReport,
  };
}
