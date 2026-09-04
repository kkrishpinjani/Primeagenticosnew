'use client';

/**
 * CrewAI pillar state/orchestration hook (Sprint 22).
 *
 * Every CrewAI component (the native `/crewai` workspace and the
 * `/crewai/console` builder — two views of the same real data) reads and
 * mutates through this hook rather than calling the services directly, same
 * boundary `useDify.ts`/`useN8n.ts` draw. Crew/agent/tool CRUD delegates to
 * the pre-existing `crewApi`/`agentApi`/`toolApi`/`llmApi` (`services/runtimeApi.ts`,
 * already used by the legacy `/crew` page) rather than duplicating them;
 * `crewAiService` only covers what didn't exist before this sprint — task
 * templates and the dashboard/execution/log/insight analytics.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import crewAiService from '@/services/crewai';
import { agentApi, crewApi, llmApi, toolApi } from '@/services/runtimeApi';
import type {
  Agent,
  Crew,
  CrewExecutionResult,
  CrewFormData,
  EngineOption,
  ToolSummary,
} from '@/types/agent';
import type {
  CrewAiDashboard,
  CrewAiExecution,
  CrewAiInsights,
  CrewAiLogEvent,
  CrewAiTask,
  CrewAiTaskPayload,
} from '@/types/crewai';

export interface UseCrewAiResult {
  /* Dashboard */
  dashboard: CrewAiDashboard | null;
  insights: CrewAiInsights | null;

  /* Crews */
  crews: Crew[];
  selectedCrewId: string | null;
  selectedCrew: Crew | null;
  selectCrew: (crewId: string | null) => void;
  createCrew: (data: CrewFormData) => Promise<Crew>;
  updateCrew: (crewId: string, data: CrewFormData) => Promise<Crew>;
  deleteCrew: (crewId: string) => Promise<void>;
  pauseCrew: (crewId: string) => Promise<Crew>;
  stopCrew: (crewId: string) => Promise<Crew>;

  /* Agents */
  agents: Agent[];
  createAgent: typeof agentApi.create;
  updateAgent: typeof agentApi.update;

  /* Tools */
  tools: ToolSummary[];

  /* Engines */
  engines: EngineOption[];

  /* Execution console */
  running: boolean;
  lastResult: CrewExecutionResult | null;
  executeCrew: (crewId: string, brief: string) => Promise<CrewExecutionResult>;
  clearResult: () => void;

  /* Execution history */
  executions: CrewAiExecution[];
  totalExecutions: number;
  loadingExecutions: boolean;
  refreshExecutions: (page?: number) => Promise<void>;

  /* Task templates (per selected crew) */
  tasks: CrewAiTask[];
  loadingTasks: boolean;
  refreshTasks: (crewId: string) => Promise<void>;
  createTask: (crewId: string, payload: CrewAiTaskPayload) => Promise<CrewAiTask>;
  updateTask: (taskId: string, payload: CrewAiTaskPayload) => Promise<CrewAiTask>;
  deleteTask: (taskId: string, crewId: string) => Promise<void>;

  /* Logs */
  logs: CrewAiLogEvent[];
  loadingLogs: boolean;
  refreshLogs: () => Promise<void>;

  /* Global */
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  clearError: () => void;
}

export function useCrewAi(): UseCrewAiResult {
  const [dashboard, setDashboard] = useState<CrewAiDashboard | null>(null);
  const [insights, setInsights] = useState<CrewAiInsights | null>(null);
  const [crews, setCrews] = useState<Crew[]>([]);
  const [selectedCrewId, setSelectedCrewId] = useState<string | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [tools, setTools] = useState<ToolSummary[]>([]);
  const [engines, setEngines] = useState<EngineOption[]>([]);

  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState<CrewExecutionResult | null>(null);

  const [executions, setExecutions] = useState<CrewAiExecution[]>([]);
  const [totalExecutions, setTotalExecutions] = useState(0);
  const [loadingExecutions, setLoadingExecutions] = useState(false);

  const [tasks, setTasks] = useState<CrewAiTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);

  const [logs, setLogs] = useState<CrewAiLogEvent[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadedOnce = useRef(false);

  const clearError = useCallback(() => setError(null), []);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setRefreshing(true);
      setError(null);

      const [crewsData, agentsData, toolsData, dashboardData, insightsData, executionsData, enginesData] =
        await Promise.all([
          crewApi.list(),
          agentApi.list(),
          toolApi.list(),
          crewAiService.dashboard(),
          crewAiService.insights(),
          crewAiService.executions(1, 50),
          llmApi.engines(),
        ]);

      setCrews(crewsData);
      setAgents(agentsData);
      setTools(toolsData);
      setDashboard(dashboardData);
      setInsights(insightsData);
      setExecutions(executionsData.executions);
      setTotalExecutions(executionsData.total);
      setEngines(enginesData.engines);
    } catch (err) {
      console.error(err);
      setError('Unable to load the CrewAI workspace.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!selectedCrewId && crews.length > 0) {
      setSelectedCrewId(crews[0].crewId);
    } else if (selectedCrewId && !crews.some((c) => c.crewId === selectedCrewId)) {
      setSelectedCrewId(crews[0]?.crewId ?? null);
    }
  }, [crews, selectedCrewId]);

  const selectedCrew = crews.find((c) => c.crewId === selectedCrewId) ?? null;

  /* ================================================================ Crews */

  const createCrew = useCallback(
    async (data: CrewFormData) => {
      const created = await crewApi.create(data);
      await refresh();
      return created;
    },
    [refresh],
  );

  const updateCrew = useCallback(
    async (crewId: string, data: CrewFormData) => {
      const updated = await crewApi.update(crewId, data);
      await refresh();
      return updated;
    },
    [refresh],
  );

  const deleteCrew = useCallback(
    async (crewId: string) => {
      await crewApi.remove(crewId);
      if (selectedCrewId === crewId) setSelectedCrewId(null);
      await refresh();
    },
    [refresh, selectedCrewId],
  );

  const pauseCrew = useCallback(async (crewId: string) => {
    const updated = await crewApi.pause(crewId);
    setCrews((current) => current.map((c) => (c.crewId === crewId ? updated : c)));
    return updated;
  }, []);

  const stopCrew = useCallback(async (crewId: string) => {
    const updated = await crewApi.stop(crewId);
    setCrews((current) => current.map((c) => (c.crewId === crewId ? updated : c)));
    return updated;
  }, []);

  /* =========================================================== Execution */

  const executeCrew = useCallback(async (crewId: string, brief: string) => {
    try {
      setRunning(true);
      setLastResult(null);
      const result = await crewApi.execute(crewId, brief);
      setLastResult(result);
      return result;
    } finally {
      setRunning(false);
      await refresh();
    }
  }, [refresh]);

  const clearResult = useCallback(() => setLastResult(null), []);

  const refreshExecutions = useCallback(async (page = 1) => {
    try {
      setLoadingExecutions(true);
      const response = await crewAiService.executions(page, 50);
      setExecutions(response.executions);
      setTotalExecutions(response.total);
    } finally {
      setLoadingExecutions(false);
    }
  }, []);

  /* =============================================================== Tasks */

  const refreshTasks = useCallback(async (crewId: string) => {
    try {
      setLoadingTasks(true);
      setTasks(await crewAiService.tasks(crewId));
    } finally {
      setLoadingTasks(false);
    }
  }, []);

  const createTask = useCallback(async (crewId: string, payload: CrewAiTaskPayload) => {
    const created = await crewAiService.createTask(crewId, payload);
    setTasks((current) => [...current, created].sort((a, b) => a.position - b.position));
    return created;
  }, []);

  const updateTask = useCallback(async (taskId: string, payload: CrewAiTaskPayload) => {
    const updated = await crewAiService.updateTask(taskId, payload);
    setTasks((current) => current.map((t) => (t.taskId === taskId ? updated : t)));
    return updated;
  }, []);

  const deleteTask = useCallback(async (taskId: string, crewId: string) => {
    await crewAiService.deleteTask(taskId);
    setTasks((current) => current.filter((t) => t.taskId !== taskId));
    await crewAiService.dashboard().then(setDashboard).catch(() => undefined);
    void crewId;
  }, []);

  /* ================================================================= Logs */

  const refreshLogs = useCallback(async () => {
    try {
      setLoadingLogs(true);
      setLogs((await crewAiService.logs()).events);
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  return {
    dashboard,
    insights,
    crews,
    selectedCrewId,
    selectedCrew,
    selectCrew: setSelectedCrewId,
    createCrew,
    updateCrew,
    deleteCrew,
    pauseCrew,
    stopCrew,
    agents,
    createAgent: agentApi.create,
    updateAgent: agentApi.update,
    tools,
    engines,
    running,
    lastResult,
    executeCrew,
    clearResult,
    executions,
    totalExecutions,
    loadingExecutions,
    refreshExecutions,
    tasks,
    loadingTasks,
    refreshTasks,
    createTask,
    updateTask,
    deleteTask,
    logs,
    loadingLogs,
    refreshLogs,
    loading,
    refreshing,
    error,
    refresh,
    clearError,
  };
}

export default useCrewAi;
