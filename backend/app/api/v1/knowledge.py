"""Memory Explorer and GraphRAG Explorer endpoints."""

import time

from fastapi import APIRouter, File, Query, UploadFile, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.knowledge import (
    ChatflowCreate,
    ChatflowExecuteRequest,
    ChatflowExecuteResponse,
    ChatflowListResponse,
    ChatflowOut,
    ChunkListResponse,
    CypherRequest,
    CypherResponse,
    DocumentListResponse,
    EntityCreate,
    EvaluationListResponse,
    EvaluationRunRequest,
    KnowledgeBaseCreate,
    KnowledgeBaseListResponse,
    KnowledgeBaseOut,
    KnowledgeDocumentOut,
    MemoryCreate,
    MemoryListResponse,
    MemoryOut,
    MemorySearchRequest,
    MemorySearchResponse,
    RelateRequest,
    RetrievalEvaluationOut,
    SubgraphResponse,
)
from app.services.chatflow import chatflow_service
from app.services.evaluation import evaluation_service
from app.services.graphrag_service import graphrag_service
from app.services.knowledge_base import knowledge_base_service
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
    results = memory_service.search(
        db,
        payload.query,
        payload.kind,
        payload.limit,
        hybrid=payload.hybridSearch,
        threshold=payload.similarityThreshold,
    )
    elapsed = int((time.perf_counter() - started) * 1000)

    def to_hit(result: dict) -> dict:
        memory = MemoryOut.model_validate(result["entry"])
        if not payload.includeMetadata:
            # Callers that only render the text can opt out of the metadata
            # blob, which dominates the response for large records.
            memory = memory.model_copy(update={"meta": {}})
        return {
            "score": result["score"],
            "match": result.get("match", "semantic"),
            "memory": memory,
        }

    return MemorySearchResponse(
        query=payload.query,
        hits=[to_hit(r) for r in results],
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


# ------------------------------------------------------- Knowledge bases
@router.get("/knowledge/dashboard", summary="Knowledge Studio counters")
def knowledge_dashboard(db: DbSession, user: CurrentUser) -> dict:
    return knowledge_base_service.dashboard(db)


@router.get("/knowledge/statistics", summary="Knowledge, memory and graph counters")
def knowledge_statistics(db: DbSession, user: CurrentUser) -> dict:
    """Everything the Studio dashboard needs, in one call."""
    graph: dict = {}
    try:
        graph = graphrag_service.stats()
    except Exception:  # noqa: BLE001 - Neo4j is optional
        graph = {}

    return {
        **knowledge_base_service.dashboard(db),
        "memory": memory_service.stats(db),
        "graph": {
            "nodes": graph.get("nodes", 0),
            "relationships": graph.get("relationships", 0),
        },
    }


@router.get("/knowledge/health", summary="Vector store, embeddings and graph status")
def knowledge_health(user: CurrentUser) -> dict:
    """Unified health across every service the Knowledge Studio depends on."""
    memory = memory_service.health()
    try:
        graph = graphrag_service.health()
    except Exception as exc:  # noqa: BLE001 - reported, not raised
        graph = {"provider": "neo4j", "available": False, "error": str(exc)}

    return {
        "vectorStore": memory.get("vectorStore", {}),
        "embeddingModel": memory.get("embeddingModel", {}),
        "graph": graph,
        "status": (
            "ok"
            if memory.get("vectorStore", {}).get("available")
            and memory.get("embeddingModel", {}).get("available")
            else "degraded"
        ),
    }


@router.get("/knowledge", response_model=KnowledgeBaseListResponse,
            summary="List knowledge bases")
def list_knowledge_bases(db: DbSession, user: CurrentUser) -> KnowledgeBaseListResponse:
    return KnowledgeBaseListResponse(
        knowledgeBases=[
            KnowledgeBaseOut(**knowledge_base_service.base_out(db, kb))
            for kb in knowledge_base_service.list_bases(db)
        ]
    )


@router.post("/knowledge", response_model=KnowledgeBaseOut,
             status_code=status.HTTP_201_CREATED, summary="Create a knowledge base")
def create_knowledge_base(
    payload: KnowledgeBaseCreate, db: DbSession, user: CurrentUser
) -> KnowledgeBaseOut:
    kb = knowledge_base_service.create_base(db, payload, created_by=user.full_name)
    return KnowledgeBaseOut(**knowledge_base_service.base_out(db, kb))


@router.get("/knowledge/{knowledge_base_id}", response_model=KnowledgeBaseOut,
            summary="Get one knowledge base")
def get_knowledge_base(
    knowledge_base_id: str, db: DbSession, user: CurrentUser
) -> KnowledgeBaseOut:
    kb = knowledge_base_service.get_base(db, knowledge_base_id)
    return KnowledgeBaseOut(**knowledge_base_service.base_out(db, kb))


@router.put("/knowledge/{knowledge_base_id}", response_model=KnowledgeBaseOut,
            summary="Update a knowledge base")
def update_knowledge_base(
    knowledge_base_id: str,
    payload: KnowledgeBaseCreate,
    db: DbSession,
    user: CurrentUser,
) -> KnowledgeBaseOut:
    kb = knowledge_base_service.update_base(db, knowledge_base_id, payload)
    return KnowledgeBaseOut(**knowledge_base_service.base_out(db, kb))


@router.delete("/knowledge/{knowledge_base_id}", status_code=status.HTTP_204_NO_CONTENT,
               summary="Delete a knowledge base and its vectors")
def delete_knowledge_base(knowledge_base_id: str, db: DbSession, user: CurrentUser) -> None:
    knowledge_base_service.delete_base(db, knowledge_base_id)


# ------------------------------------------------------------- Documents
@router.get("/knowledge/{knowledge_base_id}/documents", response_model=DocumentListResponse,
            summary="List documents in a knowledge base")
def list_documents(
    knowledge_base_id: str, db: DbSession, user: CurrentUser
) -> DocumentListResponse:
    return DocumentListResponse(
        documents=[
            KnowledgeDocumentOut(**knowledge_base_service.document_out(d))
            for d in knowledge_base_service.list_documents(db, knowledge_base_id)
        ]
    )


@router.post("/knowledge/{knowledge_base_id}/documents",
             response_model=KnowledgeDocumentOut,
             status_code=status.HTTP_201_CREATED,
             summary="Upload and index a document")
async def upload_document(
    knowledge_base_id: str,
    db: DbSession,
    user: CurrentUser,
    file: UploadFile = File(...),
) -> KnowledgeDocumentOut:
    raw = await file.read()
    doc = knowledge_base_service.ingest(
        db,
        knowledge_base_id,
        filename=file.filename or "untitled.txt",
        content_type=file.content_type or "text/plain",
        raw=raw,
        uploaded_by=user.full_name,
    )
    return KnowledgeDocumentOut(**knowledge_base_service.document_out(doc))


@router.get("/documents/{document_id}/chunks", response_model=ChunkListResponse,
            summary="Inspect a document's chunks")
def document_chunks(document_id: str, db: DbSession, user: CurrentUser) -> ChunkListResponse:
    doc = knowledge_base_service.get_document(db, document_id)
    return ChunkListResponse(
        chunks=[
            knowledge_base_service.chunk_out(c)
            for c in sorted(doc.chunks, key=lambda c: c.chunk_index)
        ]
    )


@router.post("/documents/{document_id}/reindex", response_model=KnowledgeDocumentOut,
             summary="Re-chunk and re-embed a document")
def reindex_document(
    document_id: str, db: DbSession, user: CurrentUser
) -> KnowledgeDocumentOut:
    doc = knowledge_base_service.reindex(db, document_id)
    return KnowledgeDocumentOut(**knowledge_base_service.document_out(doc))


@router.delete("/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT,
               summary="Delete a document and its vectors")
def delete_document(document_id: str, db: DbSession, user: CurrentUser) -> None:
    knowledge_base_service.delete_document(db, document_id)


# ------------------------------------------------------------- Chatflows
@router.get("/chatflows", response_model=ChatflowListResponse, summary="List chatflows")
def list_chatflows(db: DbSession, user: CurrentUser) -> ChatflowListResponse:
    return ChatflowListResponse(
        chatflows=[
            ChatflowOut(**chatflow_service.to_out(c))
            for c in chatflow_service.list_chatflows(db)
        ]
    )


@router.post("/chatflows", response_model=ChatflowOut,
             status_code=status.HTTP_201_CREATED, summary="Create a chatflow")
def create_chatflow(
    payload: ChatflowCreate, db: DbSession, user: CurrentUser
) -> ChatflowOut:
    flow = chatflow_service.create(db, payload, created_by=user.full_name)
    return ChatflowOut(**chatflow_service.to_out(flow))


@router.get("/chatflows/{chatflow_id}", response_model=ChatflowOut,
            summary="Get one chatflow")
def get_chatflow(chatflow_id: str, db: DbSession, user: CurrentUser) -> ChatflowOut:
    return ChatflowOut(**chatflow_service.to_out(chatflow_service.get(db, chatflow_id)))


@router.put("/chatflows/{chatflow_id}", response_model=ChatflowOut,
            summary="Update a chatflow")
def update_chatflow(
    chatflow_id: str, payload: ChatflowCreate, db: DbSession, user: CurrentUser
) -> ChatflowOut:
    flow = chatflow_service.update(db, chatflow_id, payload)
    return ChatflowOut(**chatflow_service.to_out(flow))


@router.delete("/chatflows/{chatflow_id}", status_code=status.HTTP_204_NO_CONTENT,
               summary="Delete a chatflow")
def delete_chatflow(chatflow_id: str, db: DbSession, user: CurrentUser) -> None:
    chatflow_service.delete(db, chatflow_id)


@router.post("/chatflows/{chatflow_id}/execute", response_model=ChatflowExecuteResponse,
             summary="Ask a grounded question")
def execute_chatflow(
    chatflow_id: str,
    payload: ChatflowExecuteRequest,
    db: DbSession,
    user: CurrentUser,
) -> ChatflowExecuteResponse:
    return ChatflowExecuteResponse(
        **chatflow_service.execute(db, chatflow_id, payload.prompt)
    )


# ------------------------------------------------------------ Evaluation
@router.get("/evaluation", response_model=EvaluationListResponse,
            summary="Retrieval evaluation history")
def list_evaluations(db: DbSession, user: CurrentUser) -> EvaluationListResponse:
    return EvaluationListResponse(
        evaluations=[
            RetrievalEvaluationOut(**evaluation_service.to_out(e))
            for e in evaluation_service.list_evaluations(db)
        ],
        summary=evaluation_service.summary(db),
    )


@router.post("/evaluation/run", response_model=RetrievalEvaluationOut,
             summary="Score one retrieval against known-relevant records")
def run_evaluation(
    payload: EvaluationRunRequest, db: DbSession, user: CurrentUser
) -> RetrievalEvaluationOut:
    row = evaluation_service.run(
        db,
        query=payload.query,
        expected_ids=payload.expectedIds,
        top_k=payload.topK,
        hybrid=payload.hybrid,
        knowledge_base_id=payload.knowledgeBaseId,
    )
    return RetrievalEvaluationOut(**evaluation_service.to_out(row))


@router.delete("/evaluation/{evaluation_id}", status_code=status.HTTP_204_NO_CONTENT,
               summary="Delete an evaluation run")
def delete_evaluation(evaluation_id: str, db: DbSession, user: CurrentUser) -> None:
    evaluation_service.delete(db, evaluation_id)
