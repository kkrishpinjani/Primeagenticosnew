"""Marketplace listings and a starting audit trail."""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.platform import AuditLog, MarketplaceListing

log = logging.getLogger(__name__)

LISTINGS: list[dict] = [
    {"kind": "agent", "name": "Procurement Negotiator", "icon": "inventory",
     "category": "Procurement", "tags": ["sourcing", "negotiation"], "verified": True,
     "rating": 4.7, "ratings_count": 84, "downloads": 412,
     "summary": "Drafts counter-offers and flags unfavourable commercial terms.",
     "payload": {"role": "Procurement Analyst", "temperature": 0.3,
                 "systemPrompt": "You negotiate supplier terms. Always quantify the cost impact "
                                 "of each clause you propose changing.",
                 "tools": ["Calculator", "Web Browser", "Document Parser"]}},
    {"kind": "agent", "name": "Policy QA Reviewer", "icon": "description",
     "category": "Compliance", "tags": ["policy", "qa"], "verified": True,
     "rating": 4.5, "ratings_count": 51, "downloads": 268,
     "summary": "Checks documents against internal policy and cites the failing rule.",
     "payload": {"role": "Compliance Reviewer", "temperature": 0.15,
                 "systemPrompt": "Check each document against policy. Cite the specific rule "
                                 "for every finding. Never infer a rule that is not written.",
                 "tools": ["Document Parser", "SQL Query"]}},
    {"kind": "agent", "name": "Data Quality Sentinel", "icon": "storage",
     "category": "Data", "tags": ["data", "monitoring"], "rating": 4.2,
     "ratings_count": 33, "downloads": 157,
     "summary": "Profiles tables and raises anomalies against expected distributions.",
     "payload": {"role": "Data Steward", "temperature": 0.2,
                 "systemPrompt": "Profile the data and report anomalies with the query you ran.",
                 "tools": ["SQL Query", "Python Sandbox", "Calculator"]}},
    {"kind": "tool", "name": "PDF Redactor", "icon": "description",
     "category": "Data", "tags": ["pdf", "privacy"], "rating": 4.4,
     "ratings_count": 27, "downloads": 198,
     "summary": "Removes personal data from PDFs before they reach an agent.",
     "payload": {}},
    {"kind": "tool", "name": "Currency Converter", "icon": "calculate",
     "category": "Computation", "tags": ["fx", "finance"], "rating": 4.8,
     "ratings_count": 62, "downloads": 341,
     "summary": "Converts between currencies using daily reference rates.",
     "payload": {}},
    {"kind": "workflow", "name": "Vendor Onboarding", "icon": "api",
     "category": "Automation", "tags": ["vendor", "onboarding"], "verified": True,
     "rating": 4.6, "ratings_count": 40, "downloads": 224,
     "summary": "Collects vendor documents, scores risk, then routes for approval.",
     "payload": {"trigger": "webhook:vendor-onboarding",
                 "nodes": [
                     {"id": "n1", "type": "agenticNode", "position": {"x": 40, "y": 60},
                      "data": {"kind": "trigger", "label": "Vendor submitted",
                               "ref": "webhook:vendor-onboarding", "description": ""}},
                     {"id": "n2", "type": "agenticNode", "position": {"x": 290, "y": 60},
                      "data": {"kind": "approval", "label": "Procurement sign-off",
                               "ref": None, "description": "Approve the new vendor"}},
                     {"id": "n3", "type": "agenticNode", "position": {"x": 540, "y": 60},
                      "data": {"kind": "end", "label": "Onboarded", "ref": None,
                               "description": ""}},
                 ],
                 "edges": [
                     {"id": "e-n1-n2", "source": "n1", "target": "n2", "label": None,
                      "animated": True},
                     {"id": "e-n2-n3", "source": "n2", "target": "n3", "label": "approved",
                      "animated": True},
                 ]}},
    {"kind": "crew", "name": "Due Diligence Crew", "icon": "forum",
     "category": "Legal", "tags": ["diligence", "legal"], "rating": 4.3,
     "ratings_count": 19, "downloads": 96,
     "summary": "Pairs a contract analyst with a risk scorer for acquisition reviews.",
     "payload": {"executionOrder": "sequential",
                 "members": ["Contract Analyst", "Vendor Risk Scorer"]}},
]

AUDIT: list[dict] = [
    {"actor": "Aarav Sharma", "action": "auth.login", "target": "admin@primeagentic.ai",
     "detail": "Signed in from 10.0.4.18", "age": 1},
    {"actor": "Meera Iyer", "action": "agent.create", "target": "Vendor Risk Scorer",
     "detail": "Created agent with 3 tools attached", "age": 6},
    {"actor": "Aarav Sharma", "action": "approval.decide", "target": "INV-88104",
     "detail": "Approved — within the 0.5% tolerance", "age": 12},
    {"actor": "Aarav Sharma", "action": "approval.decide", "target": "Initech renewal",
     "detail": "Rejected — uplift not justified", "outcome": "rejected", "age": 26},
    {"actor": "Meera Iyer", "action": "workflow.publish", "target": "Invoice Processing",
     "detail": "Published workflow to Production", "age": 30},
    {"actor": "system", "action": "apikey.revoke", "target": "legacy-integration",
     "detail": "Key rotated on schedule", "age": 48},
    {"actor": "Rohan Desai", "action": "auth.login", "target": "viewer@primeagentic.ai",
     "detail": "Signed in from 10.0.7.92", "age": 52},
    {"actor": "system", "action": "user.deactivate", "target": "contractor@primeagentic.ai",
     "detail": "Contract ended", "outcome": "success", "age": 72},
]


def seed_platform(db: Session) -> None:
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
                category=spec["category"],
                tags=spec.get("tags", []),
                icon=spec["icon"],
                rating=spec.get("rating", 4.0),
                ratings_count=spec.get("ratings_count", 0),
                downloads=spec.get("downloads", 0),
                verified=spec.get("verified", False),
                payload=spec.get("payload", {}),
            )
        )
        created += 1

    now = datetime.now(UTC).replace(tzinfo=None)
    audit_created = 0
    if (db.scalar(select(func.count()).select_from(AuditLog)) or 0) == 0:
        for spec in AUDIT:
            db.add(
                AuditLog(
                    event_id=public_id("evt"),
                    actor=spec["actor"],
                    action=spec["action"],
                    target=spec["target"],
                    outcome=spec.get("outcome", "success"),
                    detail=spec["detail"],
                    created_at=now - timedelta(hours=spec["age"]),
                )
            )
            audit_created += 1

    db.commit()
    log.info(
        "Platform seed complete — %d listings, %d audit events", created, audit_created
    )
