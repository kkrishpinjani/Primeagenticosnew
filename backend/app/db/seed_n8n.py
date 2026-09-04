"""Embedded n8n Workflow Automation Studio seed (Sprint 21).

There is deliberately no fabricated workflow, execution or audit history
here — n8n's real REST API is the source of truth for workflows and
executions (see `app/models/n8n.py`), so a seed script cannot invent them.
The one thing this *can* do honestly is what `N8nClient.status()` already
does for the Integrations panel: if `N8N_BASE_URL` is actually set in the
environment, probe it and, if it answers, register that one real connection
with a default governance policy — exactly what an admin would otherwise
type into Governance -> Connection by hand. If it is not set, or the
instance does not answer, the n8n workspace legitimately starts empty, the
same way the platform reports Ollama as unreachable rather than inventing a
model response (see `app/core/config.py`).

Not wired into `app/db/seed.py::init_db()` — the same accepted pattern every
sprint from ~13 onward follows (see `app/db/seed_marketplace.py`'s module
docstring); it runs from `smoke_sprint21.py` instead.
"""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.agent import public_id
from app.models.n8n import N8nConnection, N8nGovernanceConfig
from app.services.integrations import n8n_client

log = logging.getLogger(__name__)


def seed_n8n(db: Session) -> None:
    # An empty row can already exist here even before this seed ever runs:
    # `n8n_workflow_service.get_connection` lazily creates a disconnected
    # default the first time anything asks for one (e.g. a page load that
    # hits `/n8n/dashboard` before startup seeding). That lazy default is
    # not a real seeded connection, so it must not short-circuit seeding the
    # same way an already-configured row correctly does.
    existing = db.scalar(select(N8nConnection).limit(1))
    if existing and existing.base_url:
        return

    if not settings.N8N_BASE_URL:
        log.info("n8n seed: N8N_BASE_URL not set — the n8n workspace starts empty.")
        return

    probe = n8n_client.probe(settings.N8N_BASE_URL, settings.N8N_API_KEY)
    if not probe.success:
        log.info("n8n seed: configured instance did not answer (%s) — the n8n workspace starts empty.", probe.detail)
        return

    if existing:
        existing.base_url = settings.N8N_BASE_URL.rstrip("/")
        existing.api_key = settings.N8N_API_KEY
        existing.status = "connected"
        connection = existing
    else:
        connection = N8nConnection(
            connection_id=public_id("n8nconn"),
            name="n8n",
            display_name="n8n",
            base_url=settings.N8N_BASE_URL.rstrip("/"),
            api_key=settings.N8N_API_KEY,
            status="connected",
            environment="development",
        )
        db.add(connection)
    db.flush()
    if not db.scalar(select(N8nGovernanceConfig).limit(1)):
        db.add(N8nGovernanceConfig(config_id=public_id("n8ngov")))
    db.commit()
    log.info("n8n seed: registered the connection to '%s' from the configured environment instance.", connection.base_url)
