"""One-click demo runner for the four showcase n8n workflows.

Each demo is a real, active n8n workflow (built by
`devtools/build_demo_workflows.py`) exposed on a production webhook. This
service lists them with sample inputs and runs one by POSTing the user's inputs
to the live webhook — no simulation: the response is exactly what n8n returned.
"""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.request

from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.services.n8n_workflow_service import n8n_workflow_service

DEMOS: list[dict] = [
    {
        "slug": "lead-outreach", "path": "demo-lead-outreach", "kind": "outreach",
        "title": "Lead Outreach Writer",
        "description": "Writes a personalised LinkedIn connection note and follow-up for a prospect, and saves the lead.",
        "fields": [
            {"key": "name", "label": "Prospect name", "value": "Priya Sharma"},
            {"key": "role", "label": "Role", "value": "VP Sales"},
            {"key": "company", "label": "Company", "value": "Acme Logistics"},
            {"key": "pitch", "label": "Our offer", "value": "AI agents that automate lead follow-up", "multiline": True},
        ],
    },
    {
        "slug": "lead-qualifier", "path": "demo-lead-qualify", "kind": "qualifier",
        "title": "Lead Qualifier & Router",
        "description": "Scores a lead 0-100 with AI, then routes hot leads to sales and the rest to nurture.",
        "fields": [
            {"key": "name", "label": "Lead name", "value": "Rahul Mehta"},
            {"key": "company", "label": "Company", "value": "BigBank"},
            {"key": "budget", "label": "Budget", "value": "$200k approved"},
            {"key": "need", "label": "Need", "value": "urgent AI workflow automation"},
            {"key": "timeline", "label": "Timeline", "value": "this quarter"},
        ],
    },
    {
        "slug": "sales-agent", "path": "demo-sales-agent", "kind": "chat",
        "title": "Sales AI Agent (with memory)",
        "description": "A conversational sales assistant that remembers the whole conversation per session.",
        "fields": [
            {"key": "message", "label": "Your message", "value": "Hi, what does PrimeAgenticOS do?", "multiline": True},
        ],
    },
    {
        "slug": "cold-email", "path": "demo-cold-email", "kind": "campaign",
        "title": "Cold Email Campaign Generator",
        "description": "A director agent plans the campaign, then a copywriter agent writes a 3-email sequence.",
        "fields": [
            {"key": "product", "label": "Product", "value": "PrimeAgenticOS - governed AI agent platform"},
            {"key": "audience", "label": "Audience", "value": "CTOs at mid-size fintech companies"},
            {"key": "tone", "label": "Tone", "value": "confident, concise"},
        ],
    },
]


class N8nDemoService:
    def list_demos(self) -> list[dict]:
        return [{k: v for k, v in d.items() if k != "path"} for d in DEMOS]

    def run(self, db: Session, slug: str, inputs: dict, session_id: str | None = None) -> dict:
        demo = next((d for d in DEMOS if d["slug"] == slug), None)
        if not demo:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown demo '{slug}'.")
        conn = n8n_workflow_service.get_connection(db)
        if not (conn.base_url and conn.enabled):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="n8n is not connected.")
        body = {k: v for k, v in (inputs or {}).items() if v not in (None, "")}
        if demo["kind"] == "chat":
            body["session_id"] = session_id or "demo"
        url = f"{conn.base_url.rstrip('/')}/webhook/{demo['path']}"
        req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                     headers={"Content-Type": "application/json"})
        started = time.monotonic()
        try:
            with urllib.request.urlopen(req, timeout=600) as resp:
                raw = resp.read().decode() or "{}"
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode()[:300]
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY,
                                detail=f"n8n workflow failed ({exc.code}): {detail}")
        except (urllib.error.URLError, TimeoutError) as exc:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Could not reach n8n: {exc}")
        try:
            result = json.loads(raw)
        except ValueError:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY,
                                detail="n8n returned an empty or invalid response (is the LLM running?).")
        return {"slug": slug, "result": result, "durationMs": int((time.monotonic() - started) * 1000)}


n8n_demo_service = N8nDemoService()
