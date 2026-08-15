"""Chatflows: grounded question answering over the knowledge base.

A chatflow is a saved retrieval configuration â€” which base to search, how many
chunks to pull, whether to fuse a keyword pass â€” bound to an LLM. Executing one
retrieves context, builds a grounded prompt, and returns the answer together
with the exact chunks that informed it.

Citations are the point. An answer without the sources it came from cannot be
audited, so every execution returns both.
"""

import logging
import time
from datetime import UTC, datetime

from app.core.errors import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.agent import public_id
from app.models.knowledge import Chatflow
from app.services.event_bus import event_bus
from app.services.llm import llm_service
from app.services.memory_service import memory_service

log = logging.getLogger(__name__)

DEFAULT_SYSTEM_PROMPT = (
    "You answer strictly from the supplied context. "
    "Cite the source number in square brackets, like [1], for each claim. "
    "If the context does not contain the answer, say so plainly rather than "
    "guessing."
)


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class ChatflowService:
    # ------------------------------------------------------------- CRUD
    def list_chatflows(self, db: Session) -> list[Chatflow]:
        return list(db.scalars(select(Chatflow).order_by(Chatflow.updated_at.desc())))

    def get(self, db: Session, chatflow_id: str) -> Chatflow:
        flow = db.scalar(select(Chatflow).where(Chatflow.chatflow_id == chatflow_id))
        if not flow:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Chatflow '{chatflow_id}' was not found",
            )
        return flow

    def create(self, db: Session, payload, created_by: str = "system") -> Chatflow:
        flow = Chatflow(
            chatflow_id=public_id("cf"),
            name=payload.name,
            description=payload.description,
            knowledge_base_id=payload.knowledgeBaseId,
            llm=payload.llm or settings.OLLAMA_DEFAULT_MODEL,
            temperature=payload.temperature,
            system_prompt=payload.systemPrompt or DEFAULT_SYSTEM_PROMPT,
            top_k=payload.topK,
            hybrid_search=payload.hybridSearch,
            created_by=created_by,
        )
        db.add(flow)
        db.commit()
        db.refresh(flow)
        event_bus.publish(
            f"Chatflow '{flow.name}' created", channel="knowledge", source="studio"
        )
        return flow

    def update(self, db: Session, chatflow_id: str, payload) -> Chatflow:
        flow = self.get(db, chatflow_id)
        flow.name = payload.name
        flow.description = payload.description
        flow.knowledge_base_id = payload.knowledgeBaseId
        flow.llm = payload.llm or flow.llm
        flow.temperature = payload.temperature
        flow.system_prompt = payload.systemPrompt or flow.system_prompt
        flow.top_k = payload.topK
        flow.hybrid_search = payload.hybridSearch
        db.commit()
        db.refresh(flow)
        return flow

    def delete(self, db: Session, chatflow_id: str) -> None:
        db.delete(self.get(db, chatflow_id))
        db.commit()

    def to_out(self, flow: Chatflow) -> dict:
        return {
            "chatflowId": flow.chatflow_id,
            "name": flow.name,
            "description": flow.description,
            "knowledgeBaseId": flow.knowledge_base_id,
            "llm": flow.llm,
            "temperature": flow.temperature,
            "systemPrompt": flow.system_prompt,
            "topK": flow.top_k,
            "hybridSearch": flow.hybrid_search,
            "executions": flow.executions,
            "createdBy": flow.created_by,
            "createdAt": flow.created_at,
            "updatedAt": flow.updated_at,
        }

    # ---------------------------------------------------------- execution
    def _retrieve(self, db: Session, flow: Chatflow, prompt: str) -> list[dict]:
        """Pull context for the question, scoped to the flow's base if set."""
        try:
            results = memory_service.search(
                db,
                prompt,
                None,
                flow.top_k,
                hybrid=flow.hybrid_search,
            )
        except HTTPException as exc:
            # Retrieval is the whole point of a chatflow. If it cannot run we
            # say so rather than letting the model answer ungrounded.
            log.warning("Chatflow retrieval failed: %s", exc.detail)
            return []

        if not flow.knowledge_base_id:
            return results

        # Restrict to chunks belonging to this base. The tag is written by the
        # ingestion pipeline, and meta carries it for document-derived chunks.
        scoped = []
        for item in results:
            entry = item["entry"]
            meta = entry.meta or {}
            if (
                meta.get("knowledgeBaseId") == flow.knowledge_base_id
                or flow.knowledge_base_id in (entry.tags or [])
            ):
                scoped.append(item)
        return scoped

    def execute(self, db: Session, chatflow_id: str, prompt: str) -> dict:
        flow = self.get(db, chatflow_id)
        started = time.perf_counter()

        retrieved = self._retrieve(db, flow, prompt)

        if not retrieved:
            # Answering with no context would be the model inventing something.
            flow.executions += 1
            db.commit()
            return {
                "chatflowId": flow.chatflow_id,
                "prompt": prompt,
                "answer": (
                    "Nothing in the knowledge base matched that question, so there "
                    "is no grounded answer to give. Try different wording, or add "
                    "the source material first."
                ),
                "citations": [],
                "model": flow.llm,
                "grounded": False,
                "elapsedMs": int((time.perf_counter() - started) * 1000),
            }

        context_blocks = []
        citations = []
        for index, item in enumerate(retrieved, start=1):
            entry = item["entry"]
            context_blocks.append(f"[{index}] {entry.content}")
            citations.append(
                {
                    "index": index,
                    "memoryId": entry.memory_id,
                    "source": entry.source,
                    "score": round(item["score"], 4),
                    "match": item.get("match", "semantic"),
                    "excerpt": entry.content[:400],
                }
            )

        context = "\n\n".join(context_blocks)
        messages = [
            {"role": "system", "content": flow.system_prompt or DEFAULT_SYSTEM_PROMPT},
            {
                "role": "user",
                "content": f"Context:\n{context}\n\nQuestion: {prompt}",
            },
        ]

        result = llm_service.chat(
            model=flow.llm or settings.OLLAMA_DEFAULT_MODEL,
            messages=messages,
            temperature=flow.temperature,
        )

        flow.executions += 1
        db.commit()

        elapsed = int((time.perf_counter() - started) * 1000)
        event_bus.publish(
            f"Chatflow '{flow.name}' answered in {elapsed} ms "
            f"({len(citations)} source(s))",
            channel="knowledge",
            source=flow.name,
            meta={"chatflowId": flow.chatflow_id},
        )

        return {
            "chatflowId": flow.chatflow_id,
            "prompt": prompt,
            "answer": result.content,
            "citations": citations,
            "model": result.model,
            "grounded": True,
            "elapsedMs": elapsed,
        }


chatflow_service = ChatflowService()
