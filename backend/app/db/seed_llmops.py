"""LLMOps seed (Sprint 8).

Registers whatever this host's Ollama server actually has pulled — real
models, not a curated demo catalogue — via `GET /api/tags`, plus this host's
real GPU inventory via `nvidia-smi` (see `infrastructure_service`). Both are
best-effort: Ollama not running, or no NVIDIA GPU present, just means the
registry starts with less in it, not a failed seed.

Datasets are *not* seeded. Unlike a model or a GPU, there is no local source
of truth to auto-detect a dataset from — it starts empty and is populated by
`POST /llmops/datasets` the same way any real dataset would be.
"""

from __future__ import annotations

import logging

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.agent import public_id
from app.models.llmops import AIModel
from app.services.infrastructure_service import infrastructure_service

log = logging.getLogger(__name__)

# Brand/family inferred from the tag's name prefix rather than Ollama's own
# `details.family`, which reports architecture lineage, not brand — e.g. a
# Mistral gguf is commonly tagged `family: llama` because it shares Llama's
# attention layout, which would otherwise mislabel the model in the registry.
_FAMILY_BY_PREFIX: list[tuple[str, str, str]] = [
    ("qwen", "Qwen", "Alibaba"),
    ("llama", "Llama", "Meta"),
    ("mixtral", "Mistral", "Mistral"),
    ("mistral", "Mistral", "Mistral"),
    ("gemma", "Gemma", "Google"),
    ("phi", "Phi", "Microsoft"),
    ("deepseek", "DeepSeek", "DeepSeek"),
    ("kimi", "Kimi", "Moonshot"),
    ("nomic-embed", "Embedding", "Custom"),
    ("bge", "Embedding", "Custom"),
    ("mxbai-embed", "Embedding", "Custom"),
]


def _classify(tag: str) -> tuple[str, str]:
    base = tag.split(":", 1)[0].lower()
    for prefix, family, provider in _FAMILY_BY_PREFIX:
        if base.startswith(prefix):
            return family, provider
    return "Custom", "Custom"


def _fetch_ollama_models() -> list[dict]:
    """Best-effort — Ollama not running must not fail the whole seed."""
    try:
        response = httpx.get(f"{settings.OLLAMA_BASE_URL}/api/tags", timeout=5.0)
        response.raise_for_status()
    except httpx.HTTPError:
        log.info(
            "Ollama unreachable at %s — no local models to register", settings.OLLAMA_BASE_URL
        )
        return []
    payload = response.json()
    models = payload.get("models", [])
    return models if isinstance(models, list) else []


def seed_llmops(db: Session) -> None:
    existing_names = {m.name for m in db.scalars(select(AIModel))}

    created = 0
    for entry in _fetch_ollama_models():
        tag = entry.get("name") or entry.get("model")
        if not tag or tag in existing_names:
            continue

        details = entry.get("details") or {}
        family, provider = _classify(tag)
        is_embedding = family == "Embedding"

        db.add(
            AIModel(
                model_id=public_id("model"),
                name=tag,
                provider=provider,
                family=family,
                type="Embedding" if is_embedding else "Foundation",
                version=details.get("quantization_level") or "unquantized",
                description=(
                    # ASCII-only: DATABASE_URL has no charset=utf8mb4, so pymysql
                    # falls back to latin1 and mojibakes non-ASCII text on the
                    # round trip through MySQL (same pre-existing issue as the
                    # GPU fleet names above — see infrastructure_service.py).
                    f"Local Ollama model - {details.get('parameter_size', 'unknown size')} "
                    f"parameters, {details.get('quantization_level', 'unquantized')}."
                ),
                context_window=int(details.get("context_length") or 8192),
                parameter_count=details.get("parameter_size", ""),
                license="",
                owner="local-ollama",
                tags=["ollama", "local"],
            )
        )
        existing_names.add(tag)
        created += 1

    db.commit()
    infrastructure_service.sync_local_gpus(db)

    log.info("LLMOps seed complete — %d local Ollama model(s) registered", created)
