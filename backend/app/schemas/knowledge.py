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


class MemorySearchHit(BaseModel):
    score: float
    memory: MemoryOut


class MemorySearchResponse(BaseModel):
    query: str
    hits: list[MemorySearchHit]
    took: str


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
