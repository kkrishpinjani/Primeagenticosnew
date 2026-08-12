"""Memory and GraphRAG schemas."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

MemoryKind = Literal["vector", "semantic", "episodic"]


class MemoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    memoryId: str = Field(validation_alias="memory_id")
    kind: MemoryKind
    content: str
    summary: str
    source: str
    agentId: str | None = Field(default=None, validation_alias="agent_id")
    tags: list[str]
    meta: dict
    embedded: bool
    dimensions: int
    importance: float
    createdAt: datetime = Field(validation_alias="created_at")
    accessedAt: datetime | None = Field(default=None, validation_alias="accessed_at")
    accessCount: int = Field(validation_alias="access_count")


class MemoryListResponse(BaseModel):
    memories: list[MemoryOut]
    stats: dict


class MemoryCreate(BaseModel):
    content: str = Field(min_length=3, max_length=20_000)
    kind: MemoryKind = "vector"
    source: str = "manual"
    agentId: str | None = None
    tags: list[str] = Field(default_factory=list)
    meta: dict = Field(default_factory=dict)
    importance: float = Field(default=0.5, ge=0.0, le=1.0)


class MemorySearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=1000)
    kind: MemoryKind | None = None
    limit: int = Field(default=8, ge=1, le=50)
    # Fuse a keyword pass with the vector search, so exact tokens (codes,
    # names) are not blurred away by the embedding.
    hybridSearch: bool = False
    # Drop hits below this cosine score. Keyword-only matches report 0.0 and
    # are filtered out when a threshold is set.
    similarityThreshold: float | None = Field(default=None, ge=0.0, le=1.0)
    includeMetadata: bool = True


class MemorySearchHit(BaseModel):
    score: float
    # 'semantic' | 'keyword' | 'hybrid' — which pass surfaced this hit.
    match: str = "semantic"
    memory: MemoryOut


class MemorySearchResponse(BaseModel):
    query: str
    hits: list[MemorySearchHit]
    took: str


# -------------------------------------------------------- Knowledge bases
KnowledgeBaseStatus = Literal["Ready", "Indexing", "Error"]
KnowledgeProvider = Literal["Local", "Dify", "Custom"]
DocumentStatus = Literal[
    "Uploaded", "Parsing", "Chunking", "Embedding", "Indexed", "Failed"
]


class KnowledgeBaseCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str = ""
    provider: KnowledgeProvider = "Local"
    chunkSize: int = Field(default=1200, ge=200, le=8000)
    chunkOverlap: int = Field(default=150, ge=0, le=2000)


class KnowledgeBaseOut(BaseModel):
    knowledgeBaseId: str
    name: str
    description: str
    provider: str
    embeddingModel: str
    vectorStore: str
    status: KnowledgeBaseStatus
    documentCount: int
    chunkCount: int
    vectorCount: int
    chunkSize: int
    chunkOverlap: int
    createdBy: str
    createdAt: datetime
    updatedAt: datetime


class KnowledgeBaseListResponse(BaseModel):
    knowledgeBases: list[KnowledgeBaseOut]


class KnowledgeDocumentOut(BaseModel):
    documentId: str
    knowledgeBaseId: str
    filename: str
    contentType: str
    sizeBytes: int
    status: DocumentStatus
    error: str | None = None
    chunkCount: int
    embeddedCount: int
    uploadedBy: str
    uploadedAt: datetime
    indexedAt: datetime | None = None


class DocumentListResponse(BaseModel):
    documents: list[KnowledgeDocumentOut]


class DocumentChunkOut(BaseModel):
    chunkId: str
    documentId: str
    chunkIndex: int
    text: str
    tokenCount: int
    memoryId: str | None = None
    meta: dict


class ChunkListResponse(BaseModel):
    chunks: list[DocumentChunkOut]


# -------------------------------------------------------------- Chatflows
class ChatflowCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str = ""
    knowledgeBaseId: str | None = None
    llm: str = ""
    temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    systemPrompt: str = ""
    topK: int = Field(default=5, ge=1, le=50)
    hybridSearch: bool = True


class ChatflowOut(BaseModel):
    chatflowId: str
    name: str
    description: str
    knowledgeBaseId: str | None = None
    llm: str
    temperature: float
    systemPrompt: str
    topK: int
    hybridSearch: bool
    executions: int
    createdBy: str
    createdAt: datetime
    updatedAt: datetime


class ChatflowListResponse(BaseModel):
    chatflows: list[ChatflowOut]


class ChatflowExecuteRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=4000)


class Citation(BaseModel):
    index: int
    memoryId: str
    source: str
    score: float
    match: str
    excerpt: str


class ChatflowExecuteResponse(BaseModel):
    chatflowId: str
    prompt: str
    answer: str
    citations: list[Citation]
    model: str
    grounded: bool
    elapsedMs: int


# ------------------------------------------------------------- Evaluation
class EvaluationRunRequest(BaseModel):
    query: str = Field(min_length=1, max_length=1000)
    # Memory ids judged relevant. Without these the run is unscored.
    expectedIds: list[str] = Field(default_factory=list)
    topK: int = Field(default=5, ge=1, le=50)
    hybrid: bool = False
    knowledgeBaseId: str | None = None


class RetrievalEvaluationOut(BaseModel):
    evaluationId: str
    query: str
    knowledgeBaseId: str | None = None
    expectedIds: list[str]
    retrievedIds: list[str]
    precision: float
    recall: float
    mrr: float
    ndcg: float
    latencyMs: int
    topK: int
    hybrid: bool
    judged: bool
    createdAt: datetime


class EvaluationListResponse(BaseModel):
    evaluations: list[RetrievalEvaluationOut]
    summary: dict


# ------------------------------------------------------------------ Graph
class GraphNodeOut(BaseModel):
    id: str
    labels: list[str]
    owned: bool = False
    title: str
    properties: dict[str, Any]


class GraphEdgeOut(BaseModel):
    id: str
    source: str
    target: str
    type: str


class SubgraphResponse(BaseModel):
    nodes: list[GraphNodeOut]
    edges: list[GraphEdgeOut]


class CypherRequest(BaseModel):
    cypher: str = Field(min_length=1, max_length=4000)


class CypherResponse(BaseModel):
    columns: list[str]
    rows: list[dict]
    rowCount: int


class EntityCreate(BaseModel):
    label: str = Field(min_length=1, max_length=60)
    key: str = Field(min_length=1, max_length=140)
    properties: dict[str, Any] = Field(default_factory=dict)


class RelateRequest(BaseModel):
    fromKey: str
    toKey: str
    type: str = "RELATED_TO"
