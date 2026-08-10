"""Demo seed for workflows and approvals.

Node/edge dicts are stored exactly as React Flow consumes them, so the seeded
graphs open in the Studio canvas without any transformation.
"""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent, Crew, Tool, public_id
from app.models.workflow import Approval, Workflow

log = logging.getLogger(__name__)

COL = 250   # horizontal spacing between stages
ROW = 190   # vertical spacing between wrapped rows
PER_ROW = 4  # wrap after this many nodes

# A single long row forces the canvas to zoom out until node labels are
# unreadable. Wrapping into rows keeps the graph's aspect ratio close to the
# canvas, so `fitView` lands at a legible zoom.


def _node(node_id: str, kind: str, label: str, index: int, ref: str | None = None,
          description: str = "") -> dict:
    row, col = divmod(index, PER_ROW)
    return {
        "id": node_id,
        "type": "agenticNode",
        "position": {"x": 40 + col * COL, "y": 60 + row * ROW},
        "data": {
            "kind": kind,
            "label": label,
            "ref": ref,
            "description": description,
        },
    }


def _edge(source: str, target: str, label: str | None = None) -> dict:
    return {
        "id": f"e-{source}-{target}",
        "source": source,
        "target": target,
        "label": label,
        "animated": True,
    }


def _resolve(db: Session) -> dict[str, str | None]:
    """Map seed agent/crew/tool names to their generated public ids."""

    def agent(name: str) -> str | None:
        row = db.scalar(select(Agent).where(Agent.name == name))
        return row.agent_id if row else None

    def crew(name: str) -> str | None:
        row = db.scalar(select(Crew).where(Crew.name == name))
        return row.crew_id if row else None

    def tool(name: str) -> str | None:
        row = db.scalar(select(Tool).where(Tool.name == name))
        return row.tool_id if row else None

    return {
        "crew_contract": crew("Contract Review Crew"),
        "crew_invoice": crew("Invoice Processing Crew"),
        "agent_sap": agent("SAP Invoice Extractor"),
        "agent_knowledge": agent("Knowledge Curator"),
        "agent_vendor": agent("Vendor Risk Scorer"),
        "tool_calc": tool("Calculator"),
        "tool_vector": tool("Vector Search"),
        "tool_doc": tool("Document Parser"),
    }


def _workflows(ref: dict) -> list[dict]:
    return [
        {
            "name": "Contract Intake & Review",
            "description": "Parses an inbound contract, runs the legal crew, then gates on a human sign-off.",
            "trigger": "webhook:contract-intake",
            "status": "Published",
            "executions": 38,
            "nodes": [
                _node("n1", "trigger", "Contract received", 0,
                      "webhook:contract-intake", "Fires when a contract lands in the intake inbox"),
                _node("n2", "tool", "Parse document", 1, ref["tool_doc"],
                      "Extract clauses and parties"),
                _node("n3", "crew", "Legal review crew", 2, ref["crew_contract"],
                      "Hierarchical review by the contract crew"),
                _node("n4", "approval", "Legal sign-off", 3, None,
                      "A reviewer must approve before the contract is countersigned"),
                _node("n5", "n8n", "Countersign & file", 4, "contract-countersign",
                      "n8n workflow that countersigns and files the contract"),
                _node("n6", "notification", "Notify stakeholders", 5,
                      "legal@prime.ai", "Email the deal team"),
                _node("n7", "end", "Done", 6, None, ""),
            ],
            "edges": [
                _edge("n1", "n2"), _edge("n2", "n3"), _edge("n3", "n4"),
                _edge("n4", "n5", "approved"), _edge("n5", "n6"), _edge("n6", "n7"),
            ],
        },
        {
            "name": "Invoice Processing",
            "description": "Extracts invoice data from SAP, validates the totals and escalates mismatches.",
            "trigger": "webhook:invoice-received",
            "status": "Published",
            "executions": 127,
            "nodes": [
                _node("n1", "trigger", "Invoice received", 0, "webhook:invoice-received",
                      "Fires on a new supplier invoice"),
                _node("n2", "agent", "Extract invoice", 1, ref["agent_sap"],
                      "Pull line items and totals from SAP"),
                _node("n3", "tool", "Validate totals", 2, ref["tool_calc"],
                      "Recompute totals and tax"),
                _node("n4", "approval", "Finance approval", 3, None,
                      "Required for any invoice above the auto-approve threshold"),
                _node("n5", "dify", "Post to ledger", 4, "ledger-posting",
                      "Dify app that posts the approved invoice"),
                _node("n6", "notification", "Notify AP team", 5, "ap@prime.ai", ""),
                _node("n7", "end", "Done", 6, None, ""),
            ],
            "edges": [
                _edge("n1", "n2"), _edge("n2", "n3"), _edge("n3", "n4"),
                _edge("n4", "n5", "approved"), _edge("n5", "n6"), _edge("n6", "n7"),
            ],
        },
        {
            "name": "Knowledge Base Sync",
            "description": "Fully automated nightly ingest — no human gate, safe to run live in a demo.",
            "trigger": "schedule:nightly",
            "status": "Published",
            "executions": 96,
            "nodes": [
                _node("n1", "trigger", "Nightly schedule", 0, "schedule:nightly",
                      "Runs at 02:00 UTC"),
                _node("n2", "agent", "Curate knowledge", 1, ref["agent_knowledge"],
                      "Deduplicate and extract entities"),
                _node("n3", "tool", "Index vectors", 2, ref["tool_vector"],
                      "Write embeddings to the vector store"),
                _node("n4", "notification", "Post digest", 3, "#knowledge-ops",
                      "Summary to the ops channel"),
                _node("n5", "end", "Done", 4, None, ""),
            ],
            "edges": [
                _edge("n1", "n2"), _edge("n2", "n3"), _edge("n3", "n4"), _edge("n4", "n5"),
            ],
        },
    ]


def _approvals(now: datetime) -> list[dict]:
    return [
        {
            "title": "Countersign Acme master services agreement",
            "description": "The legal crew flagged two non-standard liability clauses (7.2, 11.4).",
            "requester": "Workflow · Contract Intake & Review",
            "category": "Contract",
            "status": "Pending",
            "priority": "High",
            "risk_score": 72,
            "payload": {"counterparty": "Acme Industries", "value": "$1.2M",
                        "term": "36 months", "flagged clauses": "7.2, 11.4"},
            "age_hours": 2,
        },
        {
            "title": "Invoice INV-88213 exceeds auto-approve threshold",
            "description": "Total is $84,200 against a purchase order of $79,000 — a 6.6% variance.",
            "requester": "Workflow · Invoice Processing",
            "category": "Finance",
            "status": "Pending",
            "priority": "Critical",
            "risk_score": 88,
            "payload": {"supplier": "Northwind Logistics", "invoice": "$84,200",
                        "purchase order": "$79,000", "variance": "6.6%"},
            "age_hours": 5,
        },
        {
            "title": "Grant SAP write access to Invoice Extractor",
            "description": "The agent currently has read-only access and cannot post exceptions.",
            "requester": "Meera Iyer",
            "category": "Access",
            "status": "Pending",
            "priority": "Medium",
            "risk_score": 45,
            "payload": {"agent": "SAP Invoice Extractor", "scope": "write",
                        "system": "SAP S/4HANA"},
            "age_hours": 9,
        },
        {
            "title": "Publish 'Vendor Risk Scorer' to the marketplace",
            "description": "Requires a review of the prompt for embedded customer data.",
            "requester": "Meera Iyer",
            "category": "Marketplace",
            "status": "Pending",
            "priority": "Low",
            "risk_score": 22,
            "payload": {"asset": "Vendor Risk Scorer", "visibility": "public"},
            "age_hours": 26,
        },
        {
            "title": "Terminate the Globex supplier contract",
            "description": "Three consecutive SLA breaches. Legal escalation requested.",
            "requester": "Workflow · Contract Intake & Review",
            "category": "Contract",
            "status": "Escalated",
            "priority": "Critical",
            "risk_score": 91,
            "payload": {"counterparty": "Globex Corp", "breaches": "3",
                        "notice period": "60 days"},
            "age_hours": 14,
        },
        {
            "title": "Invoice INV-88104 approved",
            "description": "Totals matched the purchase order within tolerance.",
            "requester": "Workflow · Invoice Processing",
            "category": "Finance",
            "status": "Approved",
            "priority": "Medium",
            "risk_score": 18,
            "payload": {"supplier": "Initech", "invoice": "$12,400"},
            "age_hours": 30,
            "decided_by": "Aarav Sharma",
            "note": "Within the 0.5% tolerance. Approved.",
        },
        {
            "title": "Auto-renew the Initech support contract",
            "description": "Renewal at a 14% uplift with no change in service levels.",
            "requester": "Workflow · Contract Intake & Review",
            "category": "Contract",
            "status": "Rejected",
            "priority": "High",
            "risk_score": 64,
            "payload": {"counterparty": "Initech", "uplift": "14%"},
            "age_hours": 48,
            "decided_by": "Aarav Sharma",
            "note": "Uplift is not justified. Renegotiate before renewal.",
        },
    ]


def seed_orchestration(db: Session) -> None:
    ref = _resolve(db)

    created_wf = 0
    for spec in _workflows(ref):
        if db.scalar(select(Workflow).where(Workflow.name == spec["name"])):
            continue
        db.add(
            Workflow(
                workflow_id=public_id("wf"),
                name=spec["name"],
                description=spec["description"],
                trigger=spec["trigger"],
                status=spec["status"],
                nodes=spec["nodes"],
                edges=spec["edges"],
                executions=spec["executions"],
                success_rate=96.4,
                avg_duration_ms=4200,
            )
        )
        created_wf += 1

    now = datetime.now(UTC).replace(tzinfo=None)
    created_apr = 0
    for spec in _approvals(now):
        if db.scalar(select(Approval).where(Approval.title == spec["title"])):
            continue
        created = now - timedelta(hours=spec["age_hours"])
        db.add(
            Approval(
                approval_id=public_id("apr"),
                title=spec["title"],
                description=spec["description"],
                requester=spec["requester"],
                category=spec["category"],
                status=spec["status"],
                priority=spec["priority"],
                risk_score=spec["risk_score"],
                payload=spec["payload"],
                created_at=created,
                sla_due_at=created + timedelta(hours=8),
                decided_by=spec.get("decided_by"),
                decided_at=created + timedelta(hours=1) if spec.get("decided_by") else None,
                decision_note=spec.get("note"),
            )
        )
        created_apr += 1

    db.commit()
    log.info(
        "Orchestration seed complete — %d workflows, %d approvals", created_wf, created_apr
    )
