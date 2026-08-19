"""Compliance framework and control monitoring (Sprint 12).

`FRAMEWORKS`/`CONTROLS` below are real, named regulatory and standards
references — NIST AI RMF, ISO/IEC 42001, the EU AI Act, GDPR, HIPAA, SOC 2 and
ISO 27001 — the same set the platform's own Sprint 12 spec documents. They are
seeded once, idempotently, the same way `eval_benchmark_service` seeds its
standard benchmark suite. Every control starts `Not Assessed` — nobody has
actually reviewed it yet, and marking it `Compliant` at seed time would be
fabricating an assessment nobody performed.
"""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.governance import ComplianceControl, ComplianceFramework

FRAMEWORKS: list[dict] = [
    {
        "name": "NIST AI Risk Management Framework (AI RMF)",
        "version": "1.0",
        "description": "Risk identification, governance, measurement and management for AI systems.",
        "controls": [
            ("GOVERN-1.1", "AI governance policies, processes and procedures are established"),
            ("MAP-1.1", "AI system context and intended use is documented"),
            ("MEASURE-2.1", "AI system performance is measured against defined metrics"),
            ("MANAGE-4.1", "Risk treatment plans are implemented and monitored"),
        ],
    },
    {
        "name": "ISO/IEC 42001",
        "version": "2023",
        "description": "AI management system controls.",
        "controls": [
            ("A.4.2", "AI management system scope is defined"),
            ("A.6.2", "AI risk assessment process is established"),
            ("A.9.2", "AI system impact assessment is performed"),
        ],
    },
    {
        "name": "EU AI Act",
        "version": "2024",
        "description": "Risk classification, obligations and transparency requirements.",
        "controls": [
            ("Art.9", "Risk management system for high-risk AI systems"),
            ("Art.13", "Transparency and provision of information to users"),
            ("Art.14", "Human oversight measures"),
        ],
    },
    {
        "name": "GDPR",
        "version": "2016/679",
        "description": "Privacy and personal data governance.",
        "controls": [
            ("Art.5", "Principles relating to processing of personal data"),
            ("Art.25", "Data protection by design and by default"),
            ("Art.35", "Data protection impact assessment"),
        ],
    },
    {
        "name": "HIPAA",
        "version": "1996",
        "description": "Healthcare AI compliance.",
        "controls": [
            ("164.308", "Administrative safeguards"),
            ("164.312", "Technical safeguards"),
        ],
    },
    {
        "name": "SOC 2",
        "version": "2017 TSC",
        "description": "Security and operational controls.",
        "controls": [
            ("CC6.1", "Logical and physical access controls"),
            ("CC7.2", "System monitoring for security events"),
        ],
    },
    {
        "name": "ISO 27001",
        "version": "2022",
        "description": "Information security governance.",
        "controls": [
            ("A.5.1", "Policies for information security"),
            ("A.8.1", "Inventory of information and other associated assets"),
        ],
    },
]


class ComplianceService:
    def ensure_seeded(self, db: Session) -> None:
        """Idempotent: create the reference frameworks/controls if missing."""
        if db.scalar(select(func.count(ComplianceFramework.id))):
            return
        for entry in FRAMEWORKS:
            framework = ComplianceFramework(
                framework_id=public_id("framework"),
                name=entry["name"],
                version=entry["version"],
                description=entry["description"],
            )
            db.add(framework)
            db.flush()
            for code, title in entry["controls"]:
                db.add(
                    ComplianceControl(
                        control_id=public_id("control"),
                        framework_id=framework.framework_id,
                        code=code,
                        title=title,
                        status="Not Assessed",
                        owner="",
                        evidence_count=0,
                    )
                )
        db.commit()

    def frameworks(self, db: Session) -> list[ComplianceFramework]:
        return list(db.scalars(select(ComplianceFramework).order_by(ComplianceFramework.name)))

    def controls(self, db: Session) -> list[ComplianceControl]:
        return list(db.scalars(select(ComplianceControl).order_by(ComplianceControl.code)))


compliance_service = ComplianceService()
