'use client';

import { get, post, put, remove, upload } from '@/services/api';
import type {
  Chatflow,
  ChatflowAnswer,
  ChatflowFormData,
  CypherResult,
  DocumentChunk,
  EvaluationRunRequest,
  EvaluationSummary,
  GraphHealth,
  GraphStats,
  KnowledgeBase,
  KnowledgeBaseFormData,
  KnowledgeDashboard,
  KnowledgeDocument,
  MemoryEntry,
  MemoryHealth,
  MemoryKind,
  MemorySearchHit,
  MemorySearchOptions,
  MemoryStats,
  RetrievalEvaluation,
  Subgraph,
} from '@/types/knowledge';

export const memoryApi = {
  list: (kind?: MemoryKind | 'all', q?: string) =>
    get<{ memories: MemoryEntry[]; stats: MemoryStats }>('/memory', {
      ...(kind && kind !== 'all' ? { kind } : {}),
      ...(q ? { q } : {}),
    }),

  health: () => get<MemoryHealth>('/memory/health'),

  create: (payload: {
    content: string;
    kind: MemoryKind;
    source?: string;
    tags?: string[];
    importance?: number;
  }) => post<MemoryEntry>('/memory', payload),

  search: (
    query: string,
    kind?: MemoryKind | 'all',
    limit = 8,
    options: MemorySearchOptions = {},
  ) =>
    post<{ query: string; hits: MemorySearchHit[]; took: string }>('/memory/search', {
      query,
      ...(kind && kind !== 'all' ? { kind } : {}),
      limit,
      hybridSearch: options.hybridSearch ?? false,
      includeMetadata: options.includeMetadata ?? true,
      ...(options.similarityThreshold !== undefined
        ? { similarityThreshold: options.similarityThreshold }
        : {}),
    }),

  reembed: () => post<{ embedded: number; failed: number }>('/memory/reembed'),
  remove: (memoryId: string) => remove<void>(`/memory/${memoryId}`),
};

export const knowledgeBaseApi = {
  dashboard: () => get<KnowledgeDashboard>('/knowledge/dashboard'),

  list: async () =>
    (await get<{ knowledgeBases: KnowledgeBase[] }>('/knowledge')).knowledgeBases,
  getById: (knowledgeBaseId: string) =>
    get<KnowledgeBase>(`/knowledge/${knowledgeBaseId}`),
  create: (data: KnowledgeBaseFormData) => post<KnowledgeBase>('/knowledge', data),
  update: (knowledgeBaseId: string, data: KnowledgeBaseFormData) =>
    put<KnowledgeBase>(`/knowledge/${knowledgeBaseId}`, data),
  remove: (knowledgeBaseId: string) => remove<void>(`/knowledge/${knowledgeBaseId}`),

  documents: async (knowledgeBaseId: string) =>
    (
      await get<{ documents: KnowledgeDocument[] }>(
        `/knowledge/${knowledgeBaseId}/documents`,
      )
    ).documents,

  uploadDocument: (
    knowledgeBaseId: string,
    file: File,
    onProgress?: (percent: number) => void,
  ) => {
    const form = new FormData();
    form.append('file', file);
    return upload<KnowledgeDocument>(
      `/knowledge/${knowledgeBaseId}/documents`,
      form,
      onProgress,
    );
  },

  chunks: async (documentId: string) =>
    (await get<{ chunks: DocumentChunk[] }>(`/documents/${documentId}/chunks`)).chunks,
  reindexDocument: (documentId: string) =>
    post<KnowledgeDocument>(`/documents/${documentId}/reindex`),
  removeDocument: (documentId: string) => remove<void>(`/documents/${documentId}`),
};

export const chatflowApi = {
  list: async () => (await get<{ chatflows: Chatflow[] }>('/chatflows')).chatflows,
  getById: (chatflowId: string) => get<Chatflow>(`/chatflows/${chatflowId}`),
  create: (data: ChatflowFormData) => post<Chatflow>('/chatflows', data),
  update: (chatflowId: string, data: ChatflowFormData) =>
    put<Chatflow>(`/chatflows/${chatflowId}`, data),
  remove: (chatflowId: string) => remove<void>(`/chatflows/${chatflowId}`),

  execute: (chatflowId: string, prompt: string) =>
    post<ChatflowAnswer>(`/chatflows/${chatflowId}/execute`, { prompt }),
};

export const evaluationApi = {
  list: () =>
    get<{ evaluations: RetrievalEvaluation[]; summary: EvaluationSummary }>('/evaluation'),
  run: (request: EvaluationRunRequest) =>
    post<RetrievalEvaluation>('/evaluation/run', request),
  remove: (evaluationId: string) => remove<void>(`/evaluation/${evaluationId}`),
};

export const graphApi = {
  health: () => get<GraphHealth>('/graph/health'),
  stats: () => get<GraphStats>('/graph/stats'),
  subgraph: (limit = 60, label?: string) =>
    get<Subgraph>('/graph/subgraph', { limit, ...(label ? { label } : {}) }),
  search: (term: string) => get<{ nodes: Subgraph['nodes'] }>('/graph/search', { term }),
  neighbours: (nodeId: string, depth = 1) =>
    get<Subgraph>(`/graph/node/${encodeURIComponent(nodeId)}/neighbours`, { depth }),
  query: (cypher: string) => post<CypherResult>('/graph/query', { cypher }),
};
