'use client';

import { get, post, remove } from '@/services/api';
import type {
  CypherResult,
  GraphHealth,
  GraphStats,
  MemoryEntry,
  MemoryHealth,
  MemoryKind,
  MemorySearchHit,
  MemoryStats,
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

  search: (query: string, kind?: MemoryKind | 'all', limit = 8) =>
    post<{ query: string; hits: MemorySearchHit[]; took: string }>('/memory/search', {
      query,
      ...(kind && kind !== 'all' ? { kind } : {}),
      limit,
    }),

  reembed: () => post<{ embedded: number; failed: number }>('/memory/reembed'),
  remove: (memoryId: string) => remove<void>(`/memory/${memoryId}`),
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
