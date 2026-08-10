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

export interface MemorySearchHit {
  score: number;
  memory: MemoryEntry;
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
