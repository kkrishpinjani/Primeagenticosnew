'use client';

import * as React from 'react';

import {
  chatflowApi,
  evaluationApi,
  graphApi,
  knowledgeBaseApi,
  memoryApi,
} from '@/services/knowledgeApi';
import type {
  Chatflow,
  ChatflowAnswer,
  ChatflowFormData,
  EvaluationRunRequest,
  EvaluationSummary,
  GraphHealth,
  GraphStats,
  KnowledgeBase,
  KnowledgeBaseFormData,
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

/** Combined counters for the Knowledge Studio dashboard. */
export interface KnowledgeDashboard {
  memories: number;
  embedded: number;
  unembedded: number;
  approxVectorBytes: number;
  graphNodes: number;
  graphRelationships: number;
  knowledgeBases: number;
  documents: number;
  chunks: number;
}

export interface UseKnowledgeResult {
  memories: MemoryEntry[];
  filteredMemories: MemoryEntry[];
  stats: MemoryStats | null;
  memoryHealth: MemoryHealth | null;

  graphStats: GraphStats | null;
  graphHealth: GraphHealth | null;

  dashboard: KnowledgeDashboard;

  loading: boolean;
  searching: boolean;
  error: string | null;

  kind: MemoryKind | 'all';
  setKind: (kind: MemoryKind | 'all') => void;

  filter: string;
  setFilter: (value: string) => void;

  /** Semantic hits, or null when no search is active. */
  hits: MemorySearchHit[] | null;
  took: string;

  refresh: () => Promise<void>;
  search: (
    query: string,
    limit?: number,
    options?: MemorySearchOptions,
  ) => Promise<void>;
  clearSearch: () => void;

  createMemory: (content: string, kind: MemoryKind, source?: string) => Promise<void>;
  deleteMemory: (memoryId: string) => Promise<void>;
  reembed: () => Promise<{ embedded: number; failed: number }>;

  loadSubgraph: (limit?: number, label?: string) => Promise<Subgraph>;

  /* -------------------------------------------------------- Knowledge bases */
  bases: KnowledgeBase[];
  basesLoading: boolean;
  refreshBases: () => Promise<void>;
  createBase: (data: KnowledgeBaseFormData) => Promise<KnowledgeBase>;
  updateBase: (id: string, data: KnowledgeBaseFormData) => Promise<KnowledgeBase>;
  deleteBase: (id: string) => Promise<void>;

  documents: KnowledgeDocument[];
  documentsLoading: boolean;
  loadDocuments: (knowledgeBaseId: string) => Promise<void>;
  uploadDocument: (
    knowledgeBaseId: string,
    file: File,
    onProgress?: (percent: number) => void,
  ) => Promise<void>;
  reindexDocument: (knowledgeBaseId: string, documentId: string) => Promise<void>;
  deleteDocument: (knowledgeBaseId: string, documentId: string) => Promise<void>;

  /* -------------------------------------------------------------- Chatflows */
  chatflows: Chatflow[];
  chatflowsLoading: boolean;
  refreshChatflows: () => Promise<void>;
  createChatflow: (data: ChatflowFormData) => Promise<Chatflow>;
  updateChatflow: (id: string, data: ChatflowFormData) => Promise<Chatflow>;
  deleteChatflow: (id: string) => Promise<void>;
  executeChatflow: (id: string, prompt: string) => Promise<ChatflowAnswer>;

  /* ------------------------------------------------------------- Evaluation */
  evaluations: RetrievalEvaluation[];
  evaluationSummary: EvaluationSummary | null;
  evaluationsLoading: boolean;
  refreshEvaluations: () => Promise<void>;
  runEvaluation: (request: EvaluationRunRequest) => Promise<RetrievalEvaluation>;
  deleteEvaluation: (id: string) => Promise<void>;
}

const message = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

/**
 * Centralised state for the Knowledge Studio: memory records, vector-store and
 * Neo4j health, and semantic search.
 *
 * Graph *rendering* state stays on the page that owns the canvas — this hook
 * exposes the counters and a loader, not the visualisation itself.
 */
export function useKnowledge(autoLoad = true): UseKnowledgeResult {
  const [memories, setMemories] = React.useState<MemoryEntry[]>([]);
  const [stats, setStats] = React.useState<MemoryStats | null>(null);
  const [memoryHealth, setMemoryHealth] = React.useState<MemoryHealth | null>(null);
  const [graphStats, setGraphStats] = React.useState<GraphStats | null>(null);
  const [graphHealth, setGraphHealth] = React.useState<GraphHealth | null>(null);

  const [loading, setLoading] = React.useState(autoLoad);
  const [searching, setSearching] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [kind, setKind] = React.useState<MemoryKind | 'all'>('all');
  const [filter, setFilter] = React.useState('');
  const [hits, setHits] = React.useState<MemorySearchHit[] | null>(null);
  const [took, setTook] = React.useState('');

  const [bases, setBases] = React.useState<KnowledgeBase[]>([]);
  const [basesLoading, setBasesLoading] = React.useState(autoLoad);
  const [documents, setDocuments] = React.useState<KnowledgeDocument[]>([]);
  const [documentsLoading, setDocumentsLoading] = React.useState(false);
  const [kbCounters, setKbCounters] = React.useState<{
    knowledgeBases: number;
    documents: number;
    chunks: number;
  } | null>(null);

  const [chatflows, setChatflows] = React.useState<Chatflow[]>([]);
  const [chatflowsLoading, setChatflowsLoading] = React.useState(autoLoad);
  const [evaluations, setEvaluations] = React.useState<RetrievalEvaluation[]>([]);
  const [evaluationSummary, setEvaluationSummary] =
    React.useState<EvaluationSummary | null>(null);
  const [evaluationsLoading, setEvaluationsLoading] = React.useState(autoLoad);

  const refresh = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const body = await memoryApi.list(kind);
      setMemories(body.memories);
      setStats(body.stats);
    } catch (err) {
      setError(message(err, 'Unable to load memory.'));
    } finally {
      setLoading(false);
    }

    // Health and graph stats are best-effort: Neo4j or Qdrant being down should
    // degrade the dashboard, not blank the memory list that already loaded.
    void memoryApi
      .health()
      .then(setMemoryHealth)
      .catch(() => setMemoryHealth(null));

    void graphApi
      .health()
      .then(async (h) => {
        setGraphHealth(h);
        if (!h.available) {
          setGraphStats(null);
          return;
        }
        try {
          setGraphStats(await graphApi.stats());
        } catch {
          setGraphStats(null);
        }
      })
      .catch(() => {
        setGraphHealth(null);
        setGraphStats(null);
      });
  }, [kind]);

  React.useEffect(() => {
    if (!autoLoad) return;
    void refresh();
  }, [autoLoad, refresh]);

  /* ---------------------------------------------------------------- Search */

  const search = React.useCallback(
    async (query: string, limit = 10, options: MemorySearchOptions = {}) => {
      if (!query.trim()) {
        setHits(null);
        return;
      }
      setSearching(true);
      setError(null);
      try {
        const res = await memoryApi.search(query.trim(), kind, limit, options);
        setHits(res.hits);
        setTook(res.took);
      } catch (err) {
        setError(message(err, 'Search failed.'));
      } finally {
        setSearching(false);
      }
    },
    [kind],
  );

  const clearSearch = React.useCallback(() => {
    setHits(null);
    setTook('');
  }, []);

  /* ----------------------------------------------------------------- Write */

  const createMemory = React.useCallback(
    async (content: string, memoryKind: MemoryKind, source = 'console') => {
      await memoryApi.create({ content, kind: memoryKind, source });
      await refresh();
    },
    [refresh],
  );

  const deleteMemory = React.useCallback(
    async (memoryId: string) => {
      await memoryApi.remove(memoryId);
      // A deleted record must not linger in a stale result set.
      setHits((prev) => prev?.filter((h) => h.memory.memoryId !== memoryId) ?? null);
      await refresh();
    },
    [refresh],
  );

  const reembed = React.useCallback(async () => {
    const result = await memoryApi.reembed();
    await refresh();
    return result;
  }, [refresh]);

  const loadSubgraph = React.useCallback(
    (limit = 60, label?: string) => graphApi.subgraph(limit, label),
    [],
  );

  /* -------------------------------------------------------- Knowledge bases */

  const refreshBases = React.useCallback(async () => {
    setBasesLoading(true);
    try {
      const [list, counters] = await Promise.all([
        knowledgeBaseApi.list(),
        knowledgeBaseApi.dashboard(),
      ]);
      setBases(list);
      setKbCounters(counters);
    } catch (err) {
      setError(message(err, 'Unable to load knowledge bases.'));
    } finally {
      setBasesLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!autoLoad) return;
    void refreshBases();
  }, [autoLoad, refreshBases]);

  const createBase = React.useCallback(
    async (data: KnowledgeBaseFormData) => {
      const created = await knowledgeBaseApi.create(data);
      await refreshBases();
      return created;
    },
    [refreshBases],
  );

  const updateBase = React.useCallback(
    async (id: string, data: KnowledgeBaseFormData) => {
      const updated = await knowledgeBaseApi.update(id, data);
      await refreshBases();
      return updated;
    },
    [refreshBases],
  );

  const deleteBase = React.useCallback(
    async (id: string) => {
      await knowledgeBaseApi.remove(id);
      // Deleting a base removes its chunk vectors, so memory counts move too.
      await Promise.all([refreshBases(), refresh()]);
    },
    [refreshBases, refresh],
  );

  const loadDocuments = React.useCallback(async (knowledgeBaseId: string) => {
    setDocumentsLoading(true);
    try {
      setDocuments(await knowledgeBaseApi.documents(knowledgeBaseId));
    } catch (err) {
      setError(message(err, 'Unable to load documents.'));
    } finally {
      setDocumentsLoading(false);
    }
  }, []);

  /**
   * Ingestion writes chunk embeddings into the shared index, so the memory
   * list, base counters and document list all move together after one.
   */
  const afterIngest = React.useCallback(
    async (knowledgeBaseId: string) => {
      await Promise.all([loadDocuments(knowledgeBaseId), refreshBases(), refresh()]);
    },
    [loadDocuments, refreshBases, refresh],
  );

  const uploadDocument = React.useCallback(
    async (
      knowledgeBaseId: string,
      file: File,
      onProgress?: (percent: number) => void,
    ) => {
      await knowledgeBaseApi.uploadDocument(knowledgeBaseId, file, onProgress);
      await afterIngest(knowledgeBaseId);
    },
    [afterIngest],
  );

  const reindexDocument = React.useCallback(
    async (knowledgeBaseId: string, documentId: string) => {
      await knowledgeBaseApi.reindexDocument(documentId);
      await afterIngest(knowledgeBaseId);
    },
    [afterIngest],
  );

  const deleteDocument = React.useCallback(
    async (knowledgeBaseId: string, documentId: string) => {
      await knowledgeBaseApi.removeDocument(documentId);
      await afterIngest(knowledgeBaseId);
    },
    [afterIngest],
  );

  /* ------------------------------------------------------------- Chatflows */

  const refreshChatflows = React.useCallback(async () => {
    setChatflowsLoading(true);
    try {
      setChatflows(await chatflowApi.list());
    } catch (err) {
      setError(message(err, 'Unable to load chatflows.'));
    } finally {
      setChatflowsLoading(false);
    }
  }, []);

  const createChatflow = React.useCallback(
    async (data: ChatflowFormData) => {
      const created = await chatflowApi.create(data);
      await refreshChatflows();
      return created;
    },
    [refreshChatflows],
  );

  const updateChatflow = React.useCallback(
    async (id: string, data: ChatflowFormData) => {
      const updated = await chatflowApi.update(id, data);
      await refreshChatflows();
      return updated;
    },
    [refreshChatflows],
  );

  const deleteChatflow = React.useCallback(
    async (id: string) => {
      await chatflowApi.remove(id);
      await refreshChatflows();
    },
    [refreshChatflows],
  );

  const executeChatflow = React.useCallback(
    async (id: string, prompt: string) => {
      const answer = await chatflowApi.execute(id, prompt);
      // Execution bumps the run counter on the flow.
      await refreshChatflows();
      return answer;
    },
    [refreshChatflows],
  );

  /* ------------------------------------------------------------ Evaluation */

  const refreshEvaluations = React.useCallback(async () => {
    setEvaluationsLoading(true);
    try {
      const body = await evaluationApi.list();
      setEvaluations(body.evaluations);
      setEvaluationSummary(body.summary);
    } catch (err) {
      setError(message(err, 'Unable to load evaluations.'));
    } finally {
      setEvaluationsLoading(false);
    }
  }, []);

  const runEvaluation = React.useCallback(
    async (request: EvaluationRunRequest) => {
      const row = await evaluationApi.run(request);
      await refreshEvaluations();
      return row;
    },
    [refreshEvaluations],
  );

  const deleteEvaluation = React.useCallback(
    async (id: string) => {
      await evaluationApi.remove(id);
      await refreshEvaluations();
    },
    [refreshEvaluations],
  );

  React.useEffect(() => {
    if (!autoLoad) return;
    void refreshChatflows();
    void refreshEvaluations();
  }, [autoLoad, refreshChatflows, refreshEvaluations]);

  /* -------------------------------------------------------------- Derived */

  const filteredMemories = React.useMemo(() => {
    const keyword = filter.trim().toLowerCase();
    if (!keyword) return memories;
    return memories.filter(
      (m) =>
        m.content.toLowerCase().includes(keyword) ||
        m.summary.toLowerCase().includes(keyword) ||
        m.source.toLowerCase().includes(keyword) ||
        m.tags.some((t) => t.toLowerCase().includes(keyword)),
    );
  }, [memories, filter]);

  const dashboard = React.useMemo<KnowledgeDashboard>(
    () => ({
      memories: stats?.total ?? 0,
      embedded: stats?.embedded ?? 0,
      unembedded: stats?.unembedded ?? 0,
      approxVectorBytes: stats?.approxVectorBytes ?? 0,
      graphNodes: graphStats?.nodes ?? 0,
      graphRelationships: graphStats?.relationships ?? 0,
      knowledgeBases: kbCounters?.knowledgeBases ?? 0,
      documents: kbCounters?.documents ?? 0,
      chunks: kbCounters?.chunks ?? 0,
    }),
    [stats, graphStats, kbCounters],
  );

  return {
    memories,
    filteredMemories,
    stats,
    memoryHealth,
    graphStats,
    graphHealth,
    dashboard,
    loading,
    searching,
    error,
    kind,
    setKind,
    filter,
    setFilter,
    hits,
    took,
    refresh,
    search,
    clearSearch,
    createMemory,
    deleteMemory,
    reembed,
    loadSubgraph,
    bases,
    basesLoading,
    refreshBases,
    createBase,
    updateBase,
    deleteBase,
    documents,
    documentsLoading,
    loadDocuments,
    uploadDocument,
    reindexDocument,
    deleteDocument,
    chatflows,
    chatflowsLoading,
    refreshChatflows,
    createChatflow,
    updateChatflow,
    deleteChatflow,
    executeChatflow,
    evaluations,
    evaluationSummary,
    evaluationsLoading,
    refreshEvaluations,
    runEvaluation,
    deleteEvaluation,
  };
}
