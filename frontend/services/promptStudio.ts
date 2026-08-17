'use client';

/**
 * Prompt Engineering Studio API layer (Sprint 9).
 *
 * Same class-with-singleton shape as `services/llmops.ts`, built on the
 * shared `services/api` helpers.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  Prompt,
  PromptAnalytics,
  PromptAnalyticsResponse,
  PromptChain,
  PromptChainResponse,
  PromptChainRun,
  PromptChainStep,
  PromptCollection,
  PromptCollectionResponse,
  PromptExecution,
  PromptExecutionResponse,
  PromptListResponse,
  PromptOptimization,
  PromptStudioDashboard,
  PromptTest,
  PromptTestResponse,
} from '@/types/promptStudio';

class PromptStudioService {
  /* ========================================================== Dashboard */

  async dashboard(): Promise<PromptStudioDashboard> {
    return get<PromptStudioDashboard>('/prompt-studio/dashboard');
  }

  /* ======================================================= Prompt Library */

  async prompts(): Promise<Prompt[]> {
    return (await get<PromptListResponse>('/prompt-studio/prompts')).prompts;
  }

  async createPrompt(prompt: Partial<Prompt>): Promise<Prompt> {
    return post<Prompt>('/prompt-studio/prompts', prompt);
  }

  async updatePrompt(promptId: string, prompt: Partial<Prompt>): Promise<Prompt> {
    return put<Prompt>(`/prompt-studio/prompts/${promptId}`, prompt);
  }

  async deletePrompt(promptId: string): Promise<void> {
    await remove<void>(`/prompt-studio/prompts/${promptId}`);
  }

  async duplicatePrompt(promptId: string): Promise<Prompt> {
    return post<Prompt>(`/prompt-studio/prompts/${promptId}/duplicate`, {});
  }

  async archivePrompt(promptId: string): Promise<Prompt> {
    return post<Prompt>(`/prompt-studio/prompts/${promptId}/archive`, {});
  }

  /* ======================================================= Prompt Execution */

  async executions(): Promise<PromptExecution[]> {
    return (await get<PromptExecutionResponse>('/prompt-studio/executions')).executions;
  }

  async executePrompt(execution: Partial<PromptExecution>): Promise<PromptExecution> {
    return post<PromptExecution>('/prompt-studio/executions', execution);
  }

  /* =========================================================== Prompt Chains */

  async chains(): Promise<PromptChain[]> {
    return (await get<PromptChainResponse>('/prompt-studio/chains')).chains;
  }

  async createChain(chain: Partial<PromptChain>): Promise<PromptChain> {
    return post<PromptChain>('/prompt-studio/chains', chain);
  }

  async updateChain(chainId: string, chain: Partial<PromptChain>): Promise<PromptChain> {
    return put<PromptChain>(`/prompt-studio/chains/${chainId}`, chain);
  }

  async deleteChain(chainId: string): Promise<void> {
    await remove<void>(`/prompt-studio/chains/${chainId}`);
  }

  async chainSteps(chainId: string): Promise<PromptChainStep[]> {
    return (await get<{ steps: PromptChainStep[] }>(`/prompt-studio/chains/${chainId}/steps`)).steps;
  }

  async addChainStep(chainId: string, step: { promptId: string; label?: string }): Promise<PromptChainStep> {
    return post<PromptChainStep>(`/prompt-studio/chains/${chainId}/steps`, step);
  }

  async removeChainStep(chainId: string, stepId: string): Promise<void> {
    await remove<void>(`/prompt-studio/chains/${chainId}/steps/${stepId}`);
  }

  async reorderChainSteps(chainId: string, stepIds: string[]): Promise<PromptChainStep[]> {
    return (
      await put<{ steps: PromptChainStep[] }>(`/prompt-studio/chains/${chainId}/steps/reorder`, { stepIds })
    ).steps;
  }

  async executeChain(chainId: string, modelId: string, input: string): Promise<PromptChainRun> {
    return post<PromptChainRun>(`/prompt-studio/chains/${chainId}/execute`, { modelId, input });
  }

  async chainRuns(chainId: string): Promise<PromptChainRun[]> {
    return (await get<{ runs: PromptChainRun[] }>(`/prompt-studio/chains/${chainId}/runs`)).runs;
  }

  /* ============================================================ Prompt Tests */

  async tests(): Promise<PromptTest[]> {
    return (await get<PromptTestResponse>('/prompt-studio/tests')).tests;
  }

  async runTest(test: Partial<PromptTest>): Promise<PromptTest> {
    return post<PromptTest>('/prompt-studio/tests', test);
  }

  /* ===================================================== Prompt Optimization */

  async optimizePrompt(promptId: string): Promise<PromptOptimization> {
    return post<PromptOptimization>(`/prompt-studio/prompts/${promptId}/optimize`, {});
  }

  /* ============================================================== Analytics */

  async analytics(): Promise<PromptAnalytics[]> {
    return (await get<PromptAnalyticsResponse>('/prompt-studio/analytics')).analytics;
  }

  /* ============================================================= Collections */

  async collections(): Promise<PromptCollection[]> {
    return (await get<PromptCollectionResponse>('/prompt-studio/collections')).collections;
  }

  async createCollection(collection: Partial<PromptCollection>): Promise<PromptCollection> {
    return post<PromptCollection>('/prompt-studio/collections', collection);
  }

  async deleteCollection(collectionId: string): Promise<void> {
    await remove<void>(`/prompt-studio/collections/${collectionId}`);
  }

  /* ========================================================== Import / Export */

  async exportPrompt(promptId: string): Promise<Prompt> {
    return get<Prompt>(`/prompt-studio/prompts/${promptId}/export`);
  }

  async importPrompt(payload: Partial<Prompt>): Promise<Prompt> {
    return post<Prompt>('/prompt-studio/prompts/import', payload);
  }
}

const promptStudioService = new PromptStudioService();

export default promptStudioService;
