"""Demo memories. Embedding happens on insert, so these are immediately searchable."""

import logging

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.memory import MemoryEntry
from app.services.memory_service import memory_service

log = logging.getLogger(__name__)


def _drop_orphaned_vectors() -> None:
    """Delete our Qdrant collection so it is rebuilt in step with the database.

    Only ever touches `settings.QDRANT_COLLECTION` — collections belonging to
    other projects on the same Qdrant instance are never named or removed.
    """
    import httpx

    from app.core.config import settings

    from app.services.vector_store import _store_key

    base = f"{settings.QDRANT_URL.rstrip('/')}/collections/{settings.QDRANT_COLLECTION}"
    try:
        with httpx.Client(timeout=10) as client:
            if client.get(base).status_code != 200:
                return
            # Delete only points belonging to THIS database. Another deployment
            # sharing the collection keeps its own vectors.
            client.post(
                f"{base}/points/delete",
                params={"wait": "true"},
                json={"filter": {"must": [{"key": "store", "match": {"value": _store_key()}}]}},
            )
            log.info(
                "Cleared this store's vectors from '%s' — its memory table was empty",
                settings.QDRANT_COLLECTION,
            )
    except Exception as exc:  # noqa: BLE001 - seeding must not block startup
        log.warning("Could not reset the vector collection: %s", exc)

MEMORIES: list[dict] = [
    # --- vector: raw recalled chunks -------------------------------------
    {"kind": "vector", "source": "Contract Analyst", "tags": ["contract", "liability"],
     "content": "Clause 7.2 of the Acme master services agreement caps aggregate liability at "
                "125% of fees paid in the preceding twelve months, which is above our standard "
                "100% ceiling."},
    {"kind": "vector", "source": "Contract Analyst", "tags": ["contract", "termination"],
     "content": "Termination for convenience requires 90 days written notice under clause 11.4. "
                "Our standard template allows 30 days, so this is a material deviation."},
    {"kind": "vector", "source": "Knowledge Curator", "tags": ["invoice", "tolerance"],
     "content": "Finance policy FIN-014 sets the invoice auto-approval tolerance at 0.5% of the "
                "purchase order value. Anything above requires human sign-off."},
    {"kind": "vector", "source": "Knowledge Curator", "tags": ["vendor", "risk"],
     "content": "Globex Corp has breached delivery SLAs three times in the last two quarters, "
                "triggering the escalation clause in their supplier agreement."},
    {"kind": "vector", "source": "Web Browser", "tags": ["vendor", "financial"],
     "content": "Northwind Logistics reported a 14% year-on-year revenue decline and a "
                "downgraded credit rating in their most recent filing."},

    # --- semantic: distilled facts ---------------------------------------
    {"kind": "semantic", "source": "Knowledge Curator", "tags": ["policy"], "importance": 0.9,
     "content": "Invoices above a 0.5% variance from their purchase order must be approved by "
                "a human before posting to the ledger."},
    {"kind": "semantic", "source": "Knowledge Curator", "tags": ["policy"], "importance": 0.85,
     "content": "Any contract clause deviating from the standard template must be flagged with "
                "its clause number and routed to Legal for review."},
    {"kind": "semantic", "source": "Compliance Auditor", "tags": ["policy", "audit"],
     "importance": 0.8,
     "content": "Audit evidence must be cited by reference. An auditor never infers evidence "
                "that is not present in the source record."},
    {"kind": "semantic", "source": "Platform", "tags": ["capability"], "importance": 0.6,
     "content": "The SAP Invoice Extractor agent has read-only access to SAP and cannot post "
                "exceptions without an access grant."},

    # --- episodic: what happened -----------------------------------------
    {"kind": "episodic", "source": "Invoice Processing", "tags": ["run", "approval"],
     "content": "Invoice INV-88213 was computed at a 6.58% variance against its purchase order, "
                "breaching the 0.5% tolerance. The workflow paused at the finance approval gate."},
    {"kind": "episodic", "source": "Invoice Processing", "tags": ["run", "approved"],
     "content": "Aarav Sharma approved invoice INV-88104 with the note 'Within the 0.5% "
                "tolerance. Approved.' and the run resumed to completion."},
    {"kind": "episodic", "source": "Contract Review Crew", "tags": ["run", "crew"],
     "content": "The Contract Review Crew ran three agents in hierarchical mode over the Acme "
                "agreement and flagged clauses 7.2 and 11.4 as non-standard."},
    {"kind": "episodic", "source": "Contract Intake", "tags": ["run", "rejected"],
     "content": "The Initech auto-renewal was rejected by Aarav Sharma because a 14% uplift "
                "was not justified by any change in service levels."},
]


def _reconcile_index(db: Session) -> None:
    """Re-embed rows whose vectors have gone missing.

    The relational store and the vector index live in different systems and can
    drift — a restored database backup, a dropped collection, an embedding
    model swap. When the index holds fewer points than the table claims are
    embedded, the rows are the source of truth and the index is rebuilt.
    Without this, search silently returns nothing and looks like a ranking bug.
    """
    from app.services.vector_store import vector_store

    claimed = db.scalar(
        select(func.count()).select_from(MemoryEntry).where(MemoryEntry.embedded.is_(True))
    ) or 0
    if not claimed:
        return

    health = vector_store.health()
    if not health.get("available"):
        return

    if not health.get("collectionExists"):
        indexed = 0
    else:
        # Count only OUR points. The collection-wide total includes every other
        # deployment sharing it, so it hides the case that matters most: after
        # the DSN changes, the store key changes with it and our old vectors
        # become unreachable while still inflating the total.
        indexed = vector_store.count_for_store()
        if indexed is None:
            return

    if indexed >= claimed:
        return

    log.warning(
        "Vector index has %d point(s) but %d memories claim to be embedded — rebuilding",
        indexed,
        claimed,
    )
    for entry in db.scalars(select(MemoryEntry)):
        entry.embedded = False
    db.commit()

    result = memory_service.reembed_all(db)
    log.info("Re-embedded %d memory/memories (%d failed)", result["embedded"], result["failed"])


def seed_knowledge(db: Session) -> None:
    existing = db.scalar(select(func.count()).select_from(MemoryEntry)) or 0
    if existing:
        log.info("Knowledge seed skipped — %d memories already present", existing)
        _reconcile_index(db)
        return

    # Qdrant lives outside this database, so dropping the relational store does
    # not clear the index. Any points left behind are orphans whose rows are
    # gone; they would surface in search results that then cannot be resolved.
    _drop_orphaned_vectors()

    created = 0
    for spec in MEMORIES:
        try:
            memory_service.create(
                db,
                content=spec["content"],
                kind=spec["kind"],
                source=spec["source"],
                tags=spec.get("tags", []),
                importance=spec.get("importance", 0.5),
            )
            created += 1
        except Exception as exc:  # noqa: BLE001 - a demo must still boot
            log.warning("Could not seed memory: %s", exc)

    embedded = db.scalar(
        select(func.count()).select_from(MemoryEntry).where(MemoryEntry.embedded.is_(True))
    ) or 0
    log.info("Knowledge seed complete — %d memories, %d embedded", created, embedded)
