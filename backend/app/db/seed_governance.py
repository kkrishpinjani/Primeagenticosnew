"""Governance bootstrap (Sprint 12) — idempotent, additive only.

Seeds the real named compliance frameworks/controls (see
`compliance_service.FRAMEWORKS`) and opens one real Pending `ModelApproval`
per registered `llmops.AIModel` that doesn't already have one — a genuine
governance gate against a real model, not a placeholder row. Policies, risks
and reports are left empty; those only mean something once a real governance
team creates them, same reasoning `seed.py` leaves Prompt Studio and the
Evaluation Center empty for user-driven content.
"""

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.governance import ModelApproval
from app.models.llmops import AIModel
from app.services.approval_service import approval_service
from app.services.compliance_service import compliance_service

log = logging.getLogger(__name__)


def seed_governance(db: Session) -> None:
    compliance_service.ensure_seeded(db)

    existing_model_ids = {a.model_id for a in db.scalars(select(ModelApproval))}
    opened = 0
    for model in db.scalars(select(AIModel)):
        if model.model_id in existing_model_ids:
            continue
        approval_service.request_approval(db, model.model_id, requested_by="system")
        opened += 1

    log.info("Governance seed complete — %d approval request(s) opened", opened)
