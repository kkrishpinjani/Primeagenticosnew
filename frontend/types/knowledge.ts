export type MemoryKind = 'vector' | 'semantic' | 'episodic';

export interface MemoryEntry {
  memoryId: string;
  kind: MemoryKind;
  content: string;
  summary: string;
  source: string;
  agentId: string | null;
  tags: string[];
  meta: Record<string, unknown>;
  embedded: boolean;
  dimensions: number;
  importance: number;
  createdAt: string;
  accessedAt: string | null;
  accessCount: number;
}

export interface MemoryStats {
  counts: Record<MemoryKind, number>;
  total: number;
  embedded: number;
  unembedded: number;
  approxVectorBytes: number;
}

/** Which retrieval pass surfaced a hit. */
export type MatchKind = 'semantic' | 'keyword' | 'hybrid';

export interface MemorySearchHit {
  score: number;
  match: MatchKind;
  memory: MemoryEntry;
}

export interface MemorySearchOptions {
  /** Fuse a keyword pass with the vector search. */
  hybridSearch?: boolean;
  /** Drop hits below this cosine score (0–1). */
  similarityThreshold?: number;
  includeMetadata?: boolean;
}

export interface MemoryHealth {
  vectorStore: {
    provider: string;
    available: boolean;
    url: string;
    collection: string;
    collectionExists?: boolean;
    otherCollections?: string[];
    points?: number;
    dimensions?: number;
    error?: string;
  };
  embeddingModel: { model?: string; available: boolean };
}

/* -------------------------------------------------------- Knowledge bases */

export type KnowledgeBaseStatus = 'Ready' | 'Indexing' | 'Error';
export type KnowledgeProvider = 'Local' | 'Dify' | 'Custom';

/** Ingestion pipeline stages, in the order a document passes through them. */
export type DocumentStatus =
  | 'Uploaded'
  | 'Parsing'
  | 'Chunking'
  | 'Embedding'
  | 'Indexed'
  | 'Failed';

export interface KnowledgeBase {
  knowledgeBaseId: string;
  name: string;
  description: string;
  provider: KnowledgeProvider;
  embeddingModel: string;
  vectorStore: string;
  status: KnowledgeBaseStatus;
  documentCount: number;
  chunkCount: number;
  vectorCount: number;
  chunkSize: number;
  chunkOverlap: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeBaseFormData {
  name: string;
  description: string;
  provider: KnowledgeProvider;
  chunkSize: number;
  chunkOverlap: number;
}

export interface KnowledgeDocument {
  documentId: string;
  knowledgeBaseId: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  status: DocumentStatus;
  error: string | null;
  chunkCount: number;
  embeddedCount: number;
  uploadedBy: string;
  uploadedAt: string;
  indexedAt: string | null;
}

export interface DocumentChunk {
  chunkId: string;
  documentId: string;
  chunkIndex: number;
  text: string;
  tokenCount: number;
  memoryId: string | null;
  meta: Record<string, unknown>;
}

export interface KnowledgeDashboard {
  knowledgeBases: number;
  documents: number;
  indexedDocuments: number;
  failedDocuments: number;
  chunks: number;
}

/* -------------------------------------------------------------- Chatflows */

export interface Chatflow {
  chatflowId: string;
  name: string;
  description: string;
  knowledgeBaseId: string | null;
  llm: string;
  temperature: number;
  systemPrompt: string;
  topK: number;
  hybridSearch: boolean;
  executions: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatflowFormData {
  name: string;
  description: string;
  knowledgeBaseId: string | null;
  llm: string;
  temperature: number;
  systemPrompt: string;
  topK: number;
  hybridSearch: boolean;
}

export interface Citation {
  index: number;
  memoryId: string;
  source: string;
  score: number;
  match: MatchKind;
  excerpt: string;
}

export interface ChatflowAnswer {
  chatflowId: string;
  prompt: string;
  answer: string;
  citations: Citation[];
  model: string;
  /** False when nothing was retrieved — the answer is a refusal, not a guess. */
  grounded: boolean;
  elapsedMs: number;
}

/* ------------------------------------------------------------- Evaluation */

export interface RetrievalEvaluation {
  evaluationId: string;
  query: string;
  knowledgeBaseId: string | null;
  expectedIds: string[];
  retrievedIds: string[];
  precision: number;
  recall: number;
  mrr: number;
  ndcg: number;
  latencyMs: number;
  topK: number;
  hybrid: boolean;
  /** False when no ground truth was supplied — scores are then not meaningful. */
  judged: boolean;
  createdAt: string;
}

export interface EvaluationSummary {
  runs: number;
  judgedRuns: number;
  avgPrecision: number;
  avgRecall: number;
  avgMrr: number;
  avgNdcg: number;
  avgLatencyMs: number;
}

export interface EvaluationRunRequest {
  query: string;
  expectedIds: string[];
  topK: number;
  hybrid: boolean;
  knowledgeBaseId?: string | null;
}

/* ------------------------------------------------------------------ Graph */

export interface GraphNode {
  id: string;
  labels: string[];
  owned: boolean;
  title: string;
  properties: Record<string, unknown>;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: string;
}

export interface Subgraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphStats {
  nodes: number;
  relationships: number;
  ownedNodes: number;
  labels: { label: string; count: number }[];
  relationshipTypes: { type: string; count: number }[];
}

export interface GraphHealth {
  provider: string;
  available: boolean;
  uri: string;
  database?: string;
  nodes?: number;
  relationships?: number;
  error?: string;
}

export interface CypherResult {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
}
