"""Embedded Dify AI Application Studio seed (Sprint 20).

There is deliberately no fabricated app, execution or audit history here —
every `DifyApplication` needs its own real base URL and API key, which a
seed script cannot invent (see `app/models/dify.py`). The one thing this
*can* do honestly is what `DifyClient.status()` already does for the
Integrations panel: if `DIFY_BASE_URL` / `DIFY_API_KEY` are actually set in
the environment, probe them and, if they answer, register that one real
application — exactly the connection an admin would otherwise paste into
"Connect Application" by hand. If they are not set, or the instance does not
answer, the Dify workspace legitimately starts empty, the same way the
platform reports Ollama as unreachable rather than inventing a model
response (see `app/core/config.py`).

Not wired into `app/db/seed.py::init_db()` — the same accepted pattern every
sprint from ~13 onward follows (see `app/db/seed_marketplace.py`'s module
docstring); it runs from `smoke_sprint20.py` instead.
"""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.agent import public_id
from app.models.dify import DifyApplication, DifyGovernanceConfig
from app.services.integrations import dify_client

log = logging.getLogger(__name__)


def seed_dify(db: Session) -> None:
    if db.scalar(select(DifyApplication).limit(1)):
        return

    if not (settings.DIFY_BASE_URL and settings.DIFY_API_KEY):
        log.info("Dify seed: DIFY_BASE_URL/DIFY_API_KEY not set — the Dify workspace starts empty.")
        return

    probe = dify_client.probe(settings.DIFY_BASE_URL, settings.DIFY_API_KEY)
    if not probe.success:
        log.info("Dify seed: configured instance did not answer (%s) — the Dify workspace starts empty.", probe.detail)
        return

    parameters = probe.payload if isinstance(probe.payload, dict) else {}
    app = DifyApplication(
        app_id=public_id("difyapp"),
        name=parameters.get("opening_statement") or "Default Dify Application",
        description="Auto-registered from DIFY_BASE_URL / DIFY_API_KEY in backend/.env.",
        mode="chat",
        status="published",
        visibility="team",
        owner="system",
        base_url=settings.DIFY_BASE_URL.rstrip("/"),
        api_key=settings.DIFY_API_KEY,
        created_by="system",
    )
    db.add(app)
    db.flush()
    db.add(DifyGovernanceConfig(config_id=public_id("difygov"), app_id=app.app_id))
    db.commit()
    log.info("Dify seed: registered '%s' from the configured environment instance.", app.name)
