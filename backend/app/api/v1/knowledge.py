"""Memory Explorer and GraphRAG Explorer endpoints."""

import time

from fastapi import APIRouter, Query, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.knowledge import (
    CypherRequest,
    CypherResponse,
    EntityCreate,
    MemoryCreate,
    MemoryListResponse,
    MemoryOut,
    MemorySearchRequest,
    MemorySearchResponse,
    RelateRequest,
    SubgraphResponse,
)
from app.services.graphrag_service import graphrag_service
from app.services.memory_service import memory_service

router = APIRouter(tags=["Knowledge"])


# --------------------------------------------------------------- Memory
@router.get("/memory", response_model=MemoryListResponse, summary="List memories")
def list_memory(
    db: DbSession,
    user: CurrentUser,
    kind: str | None = Query(default=None),
    q: str | None = Query(default=None),
) -> MemoryListResponse:
    entries = memory_service.list_memories(db, kind=kind, query=q)
    return MemoryListResponse(
        memories=[MemoryOut.model_validate(e) for e in entries],
        stats=memory_service.stats(db),
    )


@router.get("/memory/health", summary="Vector store and embedding model status")
def memory_health(user: CurrentUser) -> dict:
    return memory_service.health()


@router.post("/memory", response_model=MemoryOut, status_code=status.HTTP_201_CREATED,
             summary="Store a memory (embeds immediately)")
def create_memory(payload: MemoryCreate, db: DbSession, user: CurrentUser) -> MemoryOut:
    entry = memory_service.create(
        db,
        content=payload.content,
        kind=payload.kind,
        source=payload.source,
        agent_id=payload.agentId,
        tags=payload.tags,
        meta=payload.meta,
        importance=payload.importance,
    )
    return MemoryOut.model_validate(entry)


@router.post("/memory/search", response_model=MemorySearchResponse,
             summary="Semantic similarity search")
def search_memory(
    payload: MemorySearchRequest, db: DbSession, user: CurrentUser
) -> MemorySearchResponse:
    started = time.perf_counter()
    results = memory_service.search(db, payload.query, payload.kind, payload.limit)
    elapsed = int((time.perf_counter() - started) * 1000)
    return MemorySearchResponse(
        query=payload.query,
        hits=[
            {"score": r["score"], "memory": MemoryOut.model_validate(r["entry"])}
            for r in results
        ],
        took=f"{elapsed} ms",
    )


@router.post("/memory/reembed", summary="Embed anything that is not yet indexed")
def reembed(db: DbSession, user: CurrentUser) -> dict:
    return memory_service.reembed_all(db)


@router.delete("/memory/{memory_id}", status_code=status.HTTP_204_NO_CONTENT,
               summary="Delete a memory and its vector")
def delete_memory(memory_id: str, db: DbSession, user: CurrentUser) -> None:
    memory_service.delete(db, memory_id)


# -------------------------------------------------------------- GraphRAG
@router.get("/graph/health", summary="Neo4j connectivity")
def graph_health(user: CurrentUser) -> dict:
    return graphrag_service.health()


@router.get("/graph/stats", summary="Label and relationship counts")
def graph_stats(user: CurrentUser) -> dict:
    return graphrag_service.stats()


@router.get("/graph/subgraph", response_model=SubgraphResponse,
            summary="A slice of the graph for visualisation")
def subgraph(
    user: CurrentUser,
    limit: int = Query(default=60, ge=1, le=300),
    label: str | None = Query(default=None),
) -> SubgraphResponse:
    return SubgraphResponse(**graphrag_service.subgraph(limit=limit, label=label))


@router.get("/graph/search", summary="Find nodes by name or identifier")
def graph_search(
    user: CurrentUser,
    term: str = Query(min_length=1),
    limit: int = Query(default=25, ge=1, le=100),
) -> dict:
    return {"nodes": graphrag_service.search(term, limit)}


@router.get("/graph/node/{node_id:path}/neighbours", response_model=SubgraphResponse,
            summary="Expand a node's neighbourhood")
def neighbours(
    node_id: str,
    user: CurrentUser,
    depth: int = Query(default=1, ge=1, le=3),
) -> SubgraphResponse:
    return SubgraphResponse(**graphrag_service.neighbours(node_id, depth))


@router.post("/graph/query", response_model=CypherResponse,
             summary="Read-only Cypher console")
def cypher(payload: CypherRequest, user: CurrentUser) -> CypherResponse:
    return CypherResponse(**graphrag_service.query(payload.cypher))


@router.post("/graph/entity", summary="Create or update a node in our namespace")
def upsert_entity(payload: EntityCreate, user: CurrentUser) -> dict:
    return graphrag_service.upsert_entity(payload.label, payload.key, payload.properties)


@router.post("/graph/relate", summary="Relate two nodes in our namespace")
def relate(payload: RelateRequest, user: CurrentUser) -> dict:
    return graphrag_service.relate(payload.fromKey, payload.toKey, payload.type)
