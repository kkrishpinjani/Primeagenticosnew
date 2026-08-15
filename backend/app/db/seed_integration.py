"""Integration Hub seed (Sprint 7).

Only marketplace listings are seeded. Three things are deliberately *not*:

* **Connectors.** The catalogue ships in `connector_service` as code. A seeded
  `Connector` row would be an installation, and installing GitHub without a
  token would put a permanently broken integration in front of the operator.
* **Webhooks.** An outgoing webhook needs a real endpoint. Seeding one pointed
  at a placeholder URL would fail on its first delivery and log a failure that
  means nothing.
* **OAuth connections.** A connection is the product of a real consent flow.

The listings below carry the three asset kinds Sprint 7 introduces — Prompt,
Knowledge Pack and Evaluation — plus a workflow template, so the marketplace
demonstrates every type it advertises. Each one materialises into a real object
on install: a chatflow, an embedded knowledge base, scored evaluation runs, a
draft workflow.
"""

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.platform import MarketplaceListing

log = logging.getLogger(__name__)


LISTINGS: list[dict] = [
    # ------------------------------------------------------------- Prompts
    {
        "kind": "prompt",
        "name": "Contract Clause Analyst",
        "icon": "description",
        "category": "Legal",
        "tags": ["contracts", "legal", "review"],
        "verified": True,
        "rating": 4.6,
        "ratings_count": 38,
        "downloads": 214,
        "summary": "Extracts obligations, termination rights and liability caps, citing the clause.",
        "payload": {
            "systemPrompt": (
                "You review commercial contracts. For every finding, quote the clause "
                "number and the exact wording it rests on. If a term is absent, say it "
                "is absent — never infer one that is not written. Report obligations, "
                "termination rights, liability caps and payment terms separately."
            ),
            "temperature": 0.1,
            "topK": 8,
            "hybridSearch": True,
        },
    },
    {
        "kind": "prompt",
        "name": "Incident Postmortem Writer",
        "icon": "support_agent",
        "category": "Operations",
        "tags": ["incident", "sre", "postmortem"],
        "rating": 4.4,
        "ratings_count": 22,
        "downloads": 147,
        "summary": "Turns an incident timeline into a blameless postmortem with actions.",
        "payload": {
            "systemPrompt": (
                "Write a blameless postmortem from the timeline supplied. Separate what "
                "happened from why it happened. Every corrective action must have an "
                "owner and be falsifiable. Do not attribute cause to an individual."
            ),
            "temperature": 0.2,
            "topK": 6,
            "hybridSearch": True,
        },
    },
    # ----------------------------------------------------- Knowledge packs
    {
        "kind": "knowledge_pack",
        "name": "Vendor Risk Playbook",
        "icon": "library_books",
        "category": "Procurement",
        "tags": ["vendor", "risk", "policy"],
        "verified": True,
        "rating": 4.5,
        "ratings_count": 17,
        "downloads": 89,
        "summary": "Scoring criteria and escalation thresholds for third-party risk review.",
        "payload": {
            "chunkSize": 900,
            "chunkOverlap": 120,
            "documents": [
                {
                    "filename": "vendor-risk-scoring.md",
                    "content": (
                        "# Vendor Risk Scoring\n\n"
                        "Every third party is scored across four dimensions, each 1-5.\n\n"
                        "## Financial stability\n"
                        "Score 1 where audited accounts show two consecutive loss-making "
                        "years or a going-concern qualification. Score 5 where the vendor "
                        "holds twelve months of operating runway.\n\n"
                        "## Data handling\n"
                        "Score 1 where personal data leaves the contracting region with no "
                        "transfer mechanism. Score 5 where processing is regional, encrypted "
                        "at rest, and covered by a signed data processing agreement.\n\n"
                        "## Concentration\n"
                        "Score 1 where the vendor is the sole supplier of a critical service "
                        "with no tested exit path. Score 5 where a substitute is contracted "
                        "and exercised annually.\n\n"
                        "## Security posture\n"
                        "Score 1 where no independent assurance exists. Score 5 for a current "
                        "ISO 27001 certificate or SOC 2 Type II report with no material "
                        "exceptions.\n\n"
                        "A total below 10 requires executive sign-off before onboarding.\n"
                    ),
                },
                {
                    "filename": "escalation-thresholds.md",
                    "content": (
                        "# Escalation Thresholds\n\n"
                        "## Contract value\n"
                        "Below 25,000: category manager approves.\n"
                        "25,000 to 250,000: procurement lead and the budget holder approve.\n"
                        "Above 250,000: the finance committee approves, and legal reviews the "
                        "liability and indemnity clauses before signature.\n\n"
                        "## Renewal uplift\n"
                        "An uplift above 5% must be justified against a market comparison. An "
                        "uplift above 12% is rejected by default; overriding it requires the "
                        "budget holder to record the business reason in writing.\n\n"
                        "## Incident-driven review\n"
                        "Any vendor causing a severity-1 incident enters review within five "
                        "working days regardless of contract value.\n"
                    ),
                },
            ],
        },
    },
    # --------------------------------------------------------- Evaluations
    {
        "kind": "evaluation",
        "name": "Retrieval Quality Baseline",
        "icon": "speed",
        "category": "Quality",
        "tags": ["evaluation", "retrieval", "benchmark"],
        "rating": 4.2,
        "ratings_count": 11,
        "downloads": 64,
        "summary": "Runs a fixed question set through retrieval to establish a baseline.",
        "payload": {
            "topK": 5,
            "hybrid": True,
            "cases": [
                {"query": "What is the approval threshold for a renewal uplift?"},
                {"query": "Which vendor risk dimension covers data residency?"},
                {"query": "Who signs off a contract above 250,000?"},
                {"query": "When does an incident trigger a vendor review?"},
            ],
        },
    },
    # ----------------------------------------------------------- Templates
    {
        "kind": "template",
        "name": "Incident Triage Template",
        "icon": "account_tree",
        "category": "Operations",
        "tags": ["incident", "triage", "template"],
        "verified": True,
        "rating": 4.7,
        "ratings_count": 29,
        "downloads": 178,
        "summary": "A starting workflow that classifies an incident and routes for approval.",
        "payload": {
            "trigger": "manual",
            "nodes": [
                {
                    "id": "n1",
                    "type": "agenticNode",
                    "position": {"x": 40, "y": 80},
                    "data": {
                        "kind": "trigger",
                        "label": "Incident reported",
                        "ref": "manual",
                        "description": "",
                    },
                },
                {
                    "id": "n2",
                    "type": "agenticNode",
                    "position": {"x": 300, "y": 80},
                    "data": {
                        "kind": "approval",
                        "label": "Severity confirmed",
                        "ref": None,
                        "description": "Confirm the assigned severity before paging",
                    },
                },
                {
                    "id": "n3",
                    "type": "agenticNode",
                    "position": {"x": 560, "y": 80},
                    "data": {"kind": "end", "label": "Routed", "ref": None, "description": ""},
                },
            ],
            "edges": [
                {"id": "e-n1-n2", "source": "n1", "target": "n2", "label": None, "animated": True},
                {
                    "id": "e-n2-n3",
                    "source": "n2",
                    "target": "n3",
                    "label": "confirmed",
                    "animated": True,
                },
            ],
        },
    },
]


def seed_integration(db: Session) -> None:
    created = 0
    for spec in LISTINGS:
        if db.scalar(select(MarketplaceListing).where(MarketplaceListing.name == spec["name"])):
            continue
        db.add(
            MarketplaceListing(
                listing_id=public_id("mkt"),
                kind=spec["kind"],
                name=spec["name"],
                summary=spec["summary"],
                description=spec["summary"],
                publisher=spec.get("publisher", "PrimeAgentic Labs"),
                version=spec.get("version", "1.0.0"),
                category=spec["category"],
                tags=spec.get("tags", []),
                icon=spec["icon"],
                rating=spec.get("rating", 0.0),
                ratings_count=spec.get("ratings_count", 0),
                downloads=spec.get("downloads", 0),
                verified=spec.get("verified", False),
                payload=spec.get("payload", {}),
            )
        )
        created += 1

    db.commit()
    log.info("Integration seed complete — %d marketplace asset(s)", created)
