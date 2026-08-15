"""Memory, GraphRAG, Knowledge bases, Chatflows, Evaluation.

Ported from `app/api/v1/knowledge.py`.
"""

import time

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from app.schemas.knowledge import (
    ChatflowCreate,
    ChatflowExecuteRequest,
    CypherRequest,
    EntityCreate,
    EvaluationRunRequest,
    KnowledgeBaseCreate,
    MemoryCreate,
    MemoryOut,
    MemorySearchRequest,
    RelateRequest,
)
from app.services.chatflow import chatflow_service
from app.services.evaluation import evaluation_service
from app.services.graphrag_service import graphrag_service
from app.services.knowledge_base import knowledge_base_service
from app.services.memory_service import memory_service
from core.api import dump_many, parse
from core.db import ServiceView


def _int_param(request, name: str, default: int, low: int, high: int) -> int:
    try:
        return min(high, max(low, int(request.query_params.get(name, default))))
    except (TypeError, ValueError):
        return default


# --------------------------------------------------------------- Memory
class MemoryListView(ServiceView):
    def get(self, request):
        entries = memory_service.list_memories(
            self.db,
            kind=request.query_params.get("kind"),
            query=request.query_params.get("q"),
        )
        return Response(
            {
                "memories": dump_many(MemoryOut, entries),
                "stats": memory_service.stats(self.db),
            }
        )

    def post(self, request):
        payload = parse(MemoryCreate, request)
        entry = memory_service.create(
            self.db,
            content=payload.content,
            kind=payload.kind,
            source=payload.source,
            agent_id=payload.agentId,
            tags=payload.tags,
            meta=payload.meta,
            importance=payload.importance,
        )
        return Response(
            MemoryOut.model_validate(entry).model_dump(mode="json"),
            status=status.HTTP_201_CREATED,
        )


class MemoryHealthView(APIView):
    def get(self, request):
        return Response(memory_service.health())


class MemorySearchView(ServiceView):
    def post(self, request):
        payload = parse(MemorySearchRequest, request)
        started = time.perf_counter()
        results = memory_service.search(
            self.db,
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
                "memory": memory.model_dump(mode="json"),
            }

        return Response(
            {
                "query": payload.query,
                "hits": [to_hit(r) for r in results],
                "took": f"{elapsed} ms",
            }
        )


class MemoryReembedView(ServiceView):
    def post(self, request):
        return Response(memory_service.reembed_all(self.db))


class MemoryDetailView(ServiceView):
    def delete(self, request, memory_id):
        memory_service.delete(self.db, memory_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# -------------------------------------------------------------- GraphRAG
class GraphHealthView(APIView):
    def get(self, request):
        return Response(graphrag_service.health())


class GraphStatsView(APIView):
    def get(self, request):
        return Response(graphrag_service.stats())


class GraphSubgraphView(APIView):
    def get(self, request):
        return Response(
            graphrag_service.subgraph(
                limit=_int_param(request, "limit", 60, 1, 300),
                label=request.query_params.get("label"),
            )
        )


class GraphSearchView(APIView):
    def get(self, request):
        term = request.query_params.get("term", "")
        limit = _int_param(request, "limit", 25, 1, 100)
        return Response({"nodes": graphrag_service.search(term, limit)})


class GraphNeighboursView(APIView):
    def get(self, request, node_id):
        depth = _int_param(request, "depth", 1, 1, 3)
        return Response(graphrag_service.neighbours(node_id, depth))


class GraphQueryView(APIView):
    def post(self, request):
        return Response(graphrag_service.query(parse(CypherRequest, request).cypher))


class GraphEntityView(APIView):
    def post(self, request):
        payload = parse(EntityCreate, request)
        return Response(
            graphrag_service.upsert_entity(payload.label, payload.key, payload.properties)
        )


class GraphRelateView(APIView):
    def post(self, request):
        payload = parse(RelateRequest, request)
        return Response(graphrag_service.relate(payload.fromKey, payload.toKey, payload.type))


# ------------------------------------------------------- Knowledge bases
class KnowledgeDashboardView(ServiceView):
    def get(self, request):
        return Response(knowledge_base_service.dashboard(self.db))


class KnowledgeStatisticsView(ServiceView):
    def get(self, request):
        try:
            graph = graphrag_service.stats()
        except Exception:  # noqa: BLE001 - Neo4j is optional
            graph = {}
        return Response(
            {
                **knowledge_base_service.dashboard(self.db),
                "memory": memory_service.stats(self.db),
                "graph": {
                    "nodes": graph.get("nodes", 0),
                    "relationships": graph.get("relationships", 0),
                },
            }
        )


class KnowledgeHealthView(APIView):
    def get(self, request):
        memory = memory_service.health()
        try:
            graph = graphrag_service.health()
        except Exception as exc:  # noqa: BLE001 - reported, not raised
            graph = {"provider": "neo4j", "available": False, "error": str(exc)}

        return Response(
            {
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
        )


class KnowledgeListView(ServiceView):
    def get(self, request):
        bases = [
            knowledge_base_service.base_out(self.db, kb)
            for kb in knowledge_base_service.list_bases(self.db)
        ]
        return Response({"knowledgeBases": bases})

    def post(self, request):
        kb = knowledge_base_service.create_base(
            self.db, parse(KnowledgeBaseCreate, request), created_by=request.user.full_name
        )
        return Response(
            knowledge_base_service.base_out(self.db, kb), status=status.HTTP_201_CREATED
        )


class KnowledgeDetailView(ServiceView):
    def get(self, request, knowledge_base_id):
        kb = knowledge_base_service.get_base(self.db, knowledge_base_id)
        return Response(knowledge_base_service.base_out(self.db, kb))

    def put(self, request, knowledge_base_id):
        kb = knowledge_base_service.update_base(
            self.db, knowledge_base_id, parse(KnowledgeBaseCreate, request)
        )
        return Response(knowledge_base_service.base_out(self.db, kb))

    def delete(self, request, knowledge_base_id):
        knowledge_base_service.delete_base(self.db, knowledge_base_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------- Documents
class KnowledgeDocumentsView(ServiceView):
    def get(self, request, knowledge_base_id):
        docs = knowledge_base_service.list_documents(self.db, knowledge_base_id)
        return Response(
            {"documents": [knowledge_base_service.document_out(d) for d in docs]}
        )

    def post(self, request, knowledge_base_id):
        # DRF has already parsed the multipart body; `request.FILES` is Django's
        # equivalent of FastAPI's UploadFile.
        upload = request.FILES.get("file")
        if upload is None:
            from app.core.errors import HTTPException

            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A file is required",
            )
        doc = knowledge_base_service.ingest(
            self.db,
            knowledge_base_id,
            filename=upload.name or "untitled.txt",
            content_type=upload.content_type or "text/plain",
            raw=upload.read(),
            uploaded_by=request.user.full_name,
        )
        return Response(
            knowledge_base_service.document_out(doc), status=status.HTTP_201_CREATED
        )


class DocumentChunksView(ServiceView):
    def get(self, request, document_id):
        doc = knowledge_base_service.get_document(self.db, document_id)
        chunks = sorted(doc.chunks, key=lambda c: c.chunk_index)
        return Response(
            {"chunks": [knowledge_base_service.chunk_out(c) for c in chunks]}
        )


class DocumentReindexView(ServiceView):
    def post(self, request, document_id):
        doc = knowledge_base_service.reindex(self.db, document_id)
        return Response(knowledge_base_service.document_out(doc))


class DocumentDetailView(ServiceView):
    def delete(self, request, document_id):
        knowledge_base_service.delete_document(self.db, document_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------- Chatflows
class ChatflowListView(ServiceView):
    def get(self, request):
        flows = [
            chatflow_service.to_out(c) for c in chatflow_service.list_chatflows(self.db)
        ]
        return Response({"chatflows": flows})

    def post(self, request):
        flow = chatflow_service.create(
            self.db, parse(ChatflowCreate, request), created_by=request.user.full_name
        )
        return Response(chatflow_service.to_out(flow), status=status.HTTP_201_CREATED)


class ChatflowDetailView(ServiceView):
    def get(self, request, chatflow_id):
        return Response(chatflow_service.to_out(chatflow_service.get(self.db, chatflow_id)))

    def put(self, request, chatflow_id):
        flow = chatflow_service.update(self.db, chatflow_id, parse(ChatflowCreate, request))
        return Response(chatflow_service.to_out(flow))

    def delete(self, request, chatflow_id):
        chatflow_service.delete(self.db, chatflow_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChatflowExecuteView(ServiceView):
    def post(self, request, chatflow_id):
        payload = parse(ChatflowExecuteRequest, request)
        return Response(chatflow_service.execute(self.db, chatflow_id, payload.prompt))


# ------------------------------------------------------------ Evaluation
class EvaluationListView(ServiceView):
    def get(self, request):
        evaluations = [
            evaluation_service.to_out(e)
            for e in evaluation_service.list_evaluations(self.db)
        ]
        return Response(
            {"evaluations": evaluations, "summary": evaluation_service.summary(self.db)}
        )


class EvaluationRunView(ServiceView):
    def post(self, request):
        payload = parse(EvaluationRunRequest, request)
        row = evaluation_service.run(
            self.db,
            query=payload.query,
            expected_ids=payload.expectedIds,
            top_k=payload.topK,
            hybrid=payload.hybrid,
            knowledge_base_id=payload.knowledgeBaseId,
        )
        return Response(evaluation_service.to_out(row))


class EvaluationDetailView(ServiceView):
    def delete(self, request, evaluation_id):
        evaluation_service.delete(self.db, evaluation_id)
        return Response(status=status.HTTP_204_NO_CONTENT)
