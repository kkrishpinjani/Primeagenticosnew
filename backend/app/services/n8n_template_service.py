"""Sales & Marketing n8n template library.

Read-only catalogue of ready-made n8n workflows shipped with the backend
(`app/data/n8n_templates/`, built by `devtools/build_n8n_template_catalog.py`)
plus one write path: importing a template into the connected n8n instance.

Import goes through `n8n_workflow_service.create_workflow`, so it inherits that
path's connection check, audit trail and error mapping. Imported workflows
always arrive **inactive** — templates need the user's own credentials before
they can run, and activation stays behind the existing governance gate.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from functools import lru_cache
from pathlib import Path
from types import SimpleNamespace

from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.services.n8n_workflow_service import n8n_workflow_service

_DATA = Path(__file__).resolve().parents[1] / "data" / "n8n_templates"
_ID = re.compile(r"^[0-9a-f]{12}$")  # ids are hex digests — also blocks path traversal


@lru_cache(maxsize=1)
def _index() -> tuple[dict, ...]:
    path = _DATA / "index.json"
    if not path.exists():
        return ()
    return tuple(json.loads(path.read_text(encoding="utf-8")))


class N8nTemplateService:
    # ------------------------------------------------------------- listing
    def list_templates(
        self,
        *,
        q: str = "",
        category: str = "",
        tag: str = "",
        integration: str = "",
        ai: bool | None = None,
        limit: int = 24,
        offset: int = 0,
    ) -> dict:
        terms = [t for t in re.split(r"\s+", q.lower().strip()) if t]
        category = category.lower().strip()
        rows = []
        for t in _index():
            if category in ("sales", "marketing") and t["category"] not in (category, "both"):
                continue
            if tag and tag not in t["tags"]:
                continue
            if integration and integration not in t["integrations"]:
                continue
            if ai is not None and t["ai"] != ai:
                continue
            if terms:
                hay = " ".join([t["name"], t["description"], " ".join(t["tags"]), " ".join(t["integrations"])]).lower()
                if not all(term in hay for term in terms):
                    continue
            rows.append(t)
        limit = max(1, min(limit, 100))
        offset = max(0, offset)
        return {"templates": rows[offset : offset + limit], "total": len(rows), "limit": limit, "offset": offset}

    def facets(self) -> dict:
        idx = _index()
        return {
            "total": len(idx),
            "categories": dict(Counter(t["category"] for t in idx)),
            "tags": Counter(tag for t in idx for tag in t["tags"]).most_common(),
            "integrations": Counter(i for t in idx for i in t["integrations"]).most_common(40),
            "aiPowered": sum(1 for t in idx if t["ai"]),
        }

    # -------------------------------------------------------------- detail
    def _meta(self, template_id: str) -> dict:
        if not _ID.match(template_id):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")
        for t in _index():
            if t["id"] == template_id:
                return t
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")

    def _body(self, template_id: str) -> dict:
        path = _DATA / "workflows" / f"{template_id}.json"
        if not path.exists():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template body is missing")
        return json.loads(path.read_text(encoding="utf-8"))

    def get_template(self, template_id: str) -> dict:
        meta = self._meta(template_id)
        body = self._body(template_id)
        nodes = [
            {"name": n.get("name", ""), "type": str(n.get("type", "")).split(".")[-1]}
            for n in body["nodes"]
            if not str(n.get("type", "")).endswith("stickyNote")
        ]
        return {**meta, "nodes": nodes, "connectionCount": sum(len(v.get("main", [])) for v in body["connections"].values() if isinstance(v, dict))}

    # -------------------------------------------------------------- import
    def import_template(self, db: Session, template_id: str, actor: str, name: str | None = None) -> dict:
        meta = self._meta(template_id)
        body = self._body(template_id)
        payload = SimpleNamespace(
            name=(name or meta["name"])[:200],
            nodes=body["nodes"],
            connections=body["connections"],
            settings=body.get("settings") or {},
        )
        workflow = n8n_workflow_service.create_workflow(db, payload, actor)
        return {"workflow": workflow, "template": meta, "credentialsNeeded": meta["credentials"], "active": False}


n8n_template_service = N8nTemplateService()
