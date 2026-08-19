"""Data Quality Center (Sprint 15).

No data-profiling engine (Great Expectations, Soda, ...) is wired up yet, so
this deliberately does **not** invent row-level accuracy/consistency numbers
nobody sampled. Instead every dimension is computed live from real,
inspectable signal:

* **completeness** — the real fraction of the catalog entry's own metadata
  fields that are actually filled in (description, owner, sourceSystem,
  tags, a real classification).
* **freshness** — a deterministic decay of the asset's real `updated_at`
  age: 100% within 7 days, linearly down to 0% at 365+ days. Not a
  freshness SLA against the underlying system (none exists to check), but a
  real function of a real timestamp.
* **consistency** — real naming-hygiene checks against the asset's own
  stored fields (no leading/trailing whitespace, tags free of duplicates).
* **validity** — 100 when the asset carries a real, non-empty
  `sourceSystem`; classification is already enum-constrained by Pydantic so
  it is always valid.
* **accuracy** — for an asset linked to a real Sprint-4 `KnowledgeBase`
  (`linked_knowledge_base_id`), the real ratio of that base's documents that
  reached `status == "Indexed"`. Otherwise it honestly falls back to the
  same value as `completeness`, since no independent accuracy signal exists
  for an externally-described asset.
* **duplicateRate** — the real share of *other* catalog entries sharing this
  asset's exact `(name, sourceSystem)` pair — genuine duplicate detection
  across the catalog, not a fabricated number.

This mirrors the honesty discipline `app/models/finops.py` documents for
Ollama's real $0.00 cost and `app/models/governance.py` documents for
`ComplianceControl.evidence_count` starting at a real zero.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.dataops import DataAsset
from app.models.knowledge import KnowledgeBase


def _utcnow() -> datetime:
    # Both MySQL DATETIME and SQLite drop tzinfo on write, so comparisons
    # against a column value must be naive too — same fix every other
    # service in this codebase applies (see `dashboard.py`, `cost_service.py`).
    return datetime.now(UTC).replace(tzinfo=None)


def _status_for(score: float) -> str:
    if score >= 90:
        return "Excellent"
    if score >= 75:
        return "Good"
    if score >= 50:
        return "Warning"
    return "Critical"


class QualityService:
    def _completeness(self, asset: DataAsset) -> float:
        fields = [
            bool((asset.description or "").strip()),
            bool((asset.owner or "").strip()),
            bool((asset.source_system or "").strip()),
            bool(asset.tags),
            bool(asset.classification),
        ]
        return round((sum(fields) / len(fields)) * 100, 1)

    def _freshness(self, asset: DataAsset) -> float:
        age_days = max(0.0, (_utcnow() - asset.updated_at).total_seconds() / 86400)
        if age_days <= 7:
            return 100.0
        if age_days >= 365:
            return 0.0
        return round(100.0 * (1 - (age_days - 7) / (365 - 7)), 1)

    def _consistency(self, asset: DataAsset) -> float:
        checks = [
            asset.name == asset.name.strip() and bool(asset.name.strip()),
            len(asset.tags) == len(set(asset.tags)),
            bool((asset.source_system or "").strip()),
        ]
        return round((sum(checks) / len(checks)) * 100, 1)

    def _validity(self, asset: DataAsset) -> float:
        return 100.0 if (asset.source_system or "").strip() else 60.0

    def _accuracy(self, db: Session, asset: DataAsset, fallback: float) -> float:
        if not asset.linked_knowledge_base_id:
            return fallback
        kb = db.scalar(
            select(KnowledgeBase).where(KnowledgeBase.knowledge_base_id == asset.linked_knowledge_base_id)
        )
        if not kb or not kb.documents:
            return fallback
        indexed = sum(1 for d in kb.documents if d.status == "Indexed")
        return round((indexed / len(kb.documents)) * 100, 1)

    def _duplicate_rate(self, db: Session, asset: DataAsset) -> float:
        all_assets = list(db.scalars(select(DataAsset)))
        peers = [
            a
            for a in all_assets
            if a.asset_id != asset.asset_id
            and a.name == asset.name
            and a.source_system == asset.source_system
        ]
        if not all_assets or len(all_assets) <= 1:
            return 0.0
        return round((len(peers) / (len(all_assets) - 1)) * 100, 1) if peers else 0.0

    def metric_for(self, db: Session, asset: DataAsset) -> dict:
        completeness = self._completeness(asset)
        freshness = self._freshness(asset)
        consistency = self._consistency(asset)
        validity = self._validity(asset)
        accuracy = self._accuracy(db, asset, fallback=completeness)
        duplicate_rate = self._duplicate_rate(db, asset)

        overall = round(
            (completeness + freshness + consistency + validity + accuracy + (100 - duplicate_rate)) / 6,
            1,
        )
        return {
            "metricId": public_id("dqm"),
            "assetId": asset.asset_id,
            "completeness": completeness,
            "accuracy": accuracy,
            "consistency": consistency,
            "freshness": freshness,
            "validity": validity,
            "duplicateRate": duplicate_rate,
            "overallScore": overall,
            "status": _status_for(overall),
        }

    def metrics(self, db: Session) -> list[dict]:
        return [self.metric_for(db, asset) for asset in db.scalars(select(DataAsset))]


quality_service = QualityService()
