'use client';

/**
 * Central Prompt Engineering Studio state (Sprint 9).
 *
 * The page and its six panels stay presentational; every fetch and mutation
 * lives here, mirroring `useLLMOps`'s shape.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import promptStudioService from '@/services/promptStudio';
import type {
  Prompt,
  PromptAnalytics,
  PromptChain,
  PromptCollection,
  PromptExecution,
  PromptOptimization,
  PromptStudioDashboard,
  PromptTest,
} from '@/types/promptStudio';

export interface UsePromptStudioResult {
  dashboard: PromptStudioDashboard | null;
  prompts: Prompt[];
  executions: PromptExecution[];
  chains: PromptChain[];
  tests: PromptTest[];
  analytics: PromptAnalytics[];
  collections: PromptCollection[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  refresh: () => Promise<void>;

  createPrompt: (prompt: Partial<Prompt>) => Promise<void>;
  updatePrompt: (promptId: string, prompt: Partial<Prompt>) => Promise<void>;
  deletePrompt: (promptId: string) => Promise<void>;
  duplicatePrompt: (promptId: string) => Promise<void>;
  archivePrompt: (promptId: string) => Promise<void>;

  executePrompt: (execution: Partial<PromptExecution>) => Promise<void>;

  createChain: (chain: Partial<PromptChain>) => Promise<void>;
  updateChain: (chainId: string, chain: Partial<PromptChain>) => Promise<void>;
  deleteChain: (chainId: string) => Promise<void>;

  runTest: (test: Partial<PromptTest>) => Promise<void>;

  optimizePrompt: (promptId: string) => Promise<PromptOptimization>;

  createCollection: (collection: Partial<PromptCollection>) => Promise<void>;
  deleteCollection: (collectionId: string) => Promise<void>;
}

export function usePromptStudio(): UsePromptStudioResult {
  const [dashboard, setDashboard] = useState<PromptStudioDashboard | null>(null);
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [executions, setExecutions] = useState<PromptExecution[]>([]);
  const [chains, setChains] = useState<PromptChain[]>([]);
  const [tests, setTests] = useState<PromptTest[]>([]);
  const [analytics, setAnalytics] = useState<PromptAnalytics[]>([]);
  const [collections, setCollections] = useState<PromptCollection[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // `loading` gates whether the page shows a full-screen spinner in place of
  // the tabbed content. That's right for the very first fetch, but every
  // mutation also calls `refresh()` — toggling `loading` back to true there
  // would unmount and remount every panel (wiping local state like a
  // half-filled dialog or a dropdown selection) just to redraw a table row.
  // Only the first call blanks the page; later ones update data quietly.
  const loadedOnce = useRef(false);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setError(null);

      const [dash, promptData, executionData, chainData, testData, analyticsData, collectionData] =
        await Promise.all([
          promptStudioService.dashboard(),
          promptStudioService.prompts(),
          promptStudioService.executions(),
          promptStudioService.chains(),
          promptStudioService.tests(),
          promptStudioService.analytics(),
          promptStudioService.collections(),
        ]);

      setDashboard(dash);
      setPrompts(promptData);
      setExecutions(executionData);
      setChains(chainData);
      setTests(testData);
      setAnalytics(analyticsData);
      setCollections(collectionData);
    } catch (err) {
      console.error(err);
      setError('Unable to load Prompt Studio.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function execute(action: () => Promise<void>) {
    try {
      setSaving(true);
      await action();
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  return {
    dashboard,
    prompts,
    executions,
    chains,
    tests,
    analytics,
    collections,
    loading,
    saving,
    error,
    refresh,

    createPrompt: (prompt) => execute(() => promptStudioService.createPrompt(prompt).then(() => undefined)),
    updatePrompt: (id, prompt) => execute(() => promptStudioService.updatePrompt(id, prompt).then(() => undefined)),
    deletePrompt: (id) => execute(() => promptStudioService.deletePrompt(id)),
    duplicatePrompt: (id) => execute(() => promptStudioService.duplicatePrompt(id).then(() => undefined)),
    archivePrompt: (id) => execute(() => promptStudioService.archivePrompt(id).then(() => undefined)),

    executePrompt: (execution) => execute(() => promptStudioService.executePrompt(execution).then(() => undefined)),

    createChain: (chain) => execute(() => promptStudioService.createChain(chain).then(() => undefined)),
    updateChain: (id, chain) => execute(() => promptStudioService.updateChain(id, chain).then(() => undefined)),
    deleteChain: (id) => execute(() => promptStudioService.deleteChain(id)),

    runTest: (test) => execute(() => promptStudioService.runTest(test).then(() => undefined)),

    optimizePrompt: async (promptId) => {
      try {
        setSaving(true);
        const result = await promptStudioService.optimizePrompt(promptId);
        await refresh();
        return result;
      } finally {
        setSaving(false);
      }
    },

    createCollection: (collection) =>
      execute(() => promptStudioService.createCollection(collection).then(() => undefined)),
    deleteCollection: (id) => execute(() => promptStudioService.deleteCollection(id)),
  };
}
