"""Demo seed for the agent runtime — tools, agents and crews.

Idempotent: keyed on natural names, so re-running never duplicates rows.
"""

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.agent import Agent, Crew, CrewMember, Tool, public_id

log = logging.getLogger(__name__)

# Seeded agents must reference a model this machine can actually run, otherwise
# the builder shows a name that would silently fall back at execution time.
BIG = settings.OLLAMA_DEFAULT_MODEL   # deeper reasoning
FAST = "qwen2.5:1.5b"                 # high-volume, latency-sensitive

TOOLS: list[dict] = [
    {"name": "Calculator", "category": "Computation", "icon": "calculate",
     "description": "Arbitrary-precision arithmetic, unit conversion and statistics."},
    {"name": "SAP Connector", "category": "Enterprise", "icon": "inventory",
     "description": "Reads and writes SAP business objects over OData and BAPI."},
    {"name": "Email Dispatch", "category": "Communication", "icon": "mail",
     "description": "Sends templated transactional and notification email."},
    {"name": "Web Browser", "category": "Web", "icon": "language",
     "description": "Headless browsing, scraping and page summarisation."},
    {"name": "Python Sandbox", "category": "Code", "icon": "terminal",
     "description": "Executes untrusted Python in an isolated container."},
    {"name": "REST Client", "category": "Integration", "icon": "api",
     "description": "Generic authenticated HTTP client for any REST endpoint."},
    {"name": "SQL Query", "category": "Data", "icon": "storage",
     "description": "Read-only SQL against registered warehouse connections."},
    {"name": "Vector Search", "category": "Data", "icon": "search",
     "description": "Semantic similarity search over the embedding store.",
     "health": "Degraded"},
    {"name": "Document Parser", "category": "Data", "icon": "description",
     "description": "Extracts structured fields from PDF, DOCX and scanned images."},
    {"name": "Slack Notify", "category": "Communication", "icon": "forum",
     "description": "Posts messages and approval prompts to Slack channels.",
     "status": "Disabled"},
]

AGENTS: list[dict] = [
    {
        "name": "Contract Analyst",
        "role": "Legal Reviewer",
        "description": "Reviews commercial contracts, extracts obligations and flags risk.",
        "llm_model": BIG,
        "temperature": 0.2,
        "system_prompt": (
            "You are a senior commercial contracts analyst. Extract obligations, "
            "liabilities, termination rights and renewal terms. Flag anything that "
            "deviates from standard terms and cite the clause number."
        ),
        "graphrag_enabled": True,
        "tools": ["Document Parser", "Vector Search", "Web Browser"],
        "executions": 184, "avg_duration_ms": 4120, "success_rate": 97.8,
    },
    {
        "name": "SAP Invoice Extractor",
        "role": "Finance Operations",
        "description": "Pulls invoice data from SAP, validates totals and posts exceptions.",
        "llm_model": BIG,
        "temperature": 0.1,
        "system_prompt": (
            "You process supplier invoices. Validate line totals against the purchase "
            "order, check tax treatment, and raise an exception for any mismatch above "
            "0.5%. Never approve an invoice yourself."
        ),
        "tools": ["SAP Connector", "Calculator", "SQL Query"],
        "executions": 512, "avg_duration_ms": 2380, "success_rate": 99.2,
    },
    {
        "name": "Knowledge Curator",
        "role": "Knowledge Engineer",
        "description": "Ingests documents into the vector store and maintains the graph.",
        "llm_model": BIG,
        "temperature": 0.35,
        "system_prompt": (
            "You maintain the enterprise knowledge base. Deduplicate before ingesting, "
            "extract entities and relationships, and keep the graph schema consistent."
        ),
        "graphrag_enabled": True,
        "tools": ["Document Parser", "Vector Search", "Python Sandbox"],
        "executions": 96, "avg_duration_ms": 8940, "success_rate": 94.8,
    },
    {
        "name": "Vendor Risk Scorer",
        "role": "Procurement Analyst",
        "description": "Scores suppliers on financial, compliance and delivery risk.",
        "llm_model": BIG,
        "temperature": 0.25,
        "system_prompt": (
            "Score each vendor 0-100 across financial stability, compliance posture and "
            "delivery reliability. Always show the evidence behind each sub-score."
        ),
        "tools": ["Web Browser", "REST Client", "Calculator"],
        "executions": 47, "avg_duration_ms": 11200, "success_rate": 91.5,
    },
    {
        "name": "Support Triage Bot",
        "role": "Customer Operations",
        "description": "Classifies inbound tickets and routes them to the right queue.",
        "llm_model": FAST,
        "temperature": 0.4,
        "system_prompt": (
            "Classify each ticket by product area, severity and sentiment, then route it. "
            "Escalate anything mentioning data loss or a security incident immediately."
        ),
        # Deliberately disabled so the Agents screen shows every status. It is
        # kept out of all crews on purpose — a disabled member would make its
        # crew report a failed step on the very first demo run.
        "status": "Disabled",
        "tools": ["Email Dispatch", "SQL Query"],
        "executions": 1_284, "avg_duration_ms": 640, "success_rate": 98.9,
    },
    {
        "name": "Compliance Auditor",
        "role": "Risk & Compliance",
        "description": "Checks completed workflows against policy and writes the audit note.",
        "llm_model": BIG,
        "temperature": 0.15,
        "system_prompt": (
            "Audit each completed workflow against the applicable control set. Produce a "
            "pass/fail per control with the evidence reference. Never infer evidence."
        ),
        "graphrag_enabled": True,
        "tools": ["SQL Query", "Document Parser"],
        "executions": 23, "avg_duration_ms": 6800, "success_rate": 100.0,
    },
]

CREWS: list[dict] = [
    {
        "name": "Contract Review Crew",
        "description": "End-to-end commercial contract intake, analysis and sign-off prep.",
        "manager": "Contract Analyst",
        "execution_order": "hierarchical",
        "shared_memory": True,
        "workflow_binding": "contract-intake",
        "executions": 38,
        "members": [
            ("Contract Analyst", "Lead Reviewer"),
            ("Knowledge Curator", "Context Provider"),
            ("Compliance Auditor", "Policy Check"),
        ],
    },
    {
        "name": "Invoice Processing Crew",
        "description": "Extracts, validates and reconciles supplier invoices from SAP.",
        "manager": "SAP Invoice Extractor",
        "execution_order": "sequential",
        "shared_memory": True,
        "workflow_binding": "invoice-received",
        "executions": 127,
        "members": [
            ("SAP Invoice Extractor", "Extractor"),
            ("Vendor Risk Scorer", "Risk Check"),
        ],
    },
]


def seed_runtime(db: Session) -> None:
    # --- Tools ---
    tools: dict[str, Tool] = {}
    for spec in TOOLS:
        tool = db.scalar(select(Tool).where(Tool.name == spec["name"]))
        if not tool:
            tool = Tool(
                tool_id=public_id("tool"),
                name=spec["name"],
                description=spec["description"],
                category=spec["category"],
                icon=spec["icon"],
                status=spec.get("status", "Loaded"),
                health=spec.get("health", "Healthy"),
                version=spec.get("version", "1.4.2"),
                docs_url=f"https://docs.primeagentic.ai/tools/{spec['name'].lower().replace(' ', '-')}",
            )
            db.add(tool)
        tools[spec["name"]] = tool
    db.flush()

    # --- Agents ---
    agents: dict[str, Agent] = {}
    for spec in AGENTS:
        agent = db.scalar(select(Agent).where(Agent.name == spec["name"]))
        if not agent:
            agent = Agent(
                agent_id=public_id("agt"),
                name=spec["name"],
                role=spec["role"],
                description=spec["description"],
                llm_provider=settings.LLM_PROVIDER,
                llm_model=spec["llm_model"],
                temperature=spec["temperature"],
                max_tokens=spec.get("max_tokens", 8192),
                system_prompt=spec["system_prompt"],
                status=spec.get("status", "Ready"),
                memory_enabled=spec.get("memory_enabled", True),
                graphrag_enabled=spec.get("graphrag_enabled", False),
                executions=spec["executions"],
                avg_duration_ms=spec["avg_duration_ms"],
                success_rate=spec["success_rate"],
            )
            agent.tools = [tools[t] for t in spec["tools"] if t in tools]
            db.add(agent)
        agents[spec["name"]] = agent
    db.flush()

    # --- Crews ---
    for spec in CREWS:
        if db.scalar(select(Crew).where(Crew.name == spec["name"])):
            continue
        crew = Crew(
            crew_id=public_id("crew"),
            name=spec["name"],
            description=spec["description"],
            manager_pk=agents[spec["manager"]].id,
            execution_order=spec["execution_order"],
            shared_memory=spec["shared_memory"],
            workflow_binding=spec["workflow_binding"],
            executions=spec["executions"],
        )
        for position, (agent_name, role) in enumerate(spec["members"]):
            crew.members.append(
                CrewMember(agent_pk=agents[agent_name].id, role=role, position=position)
            )
        db.add(crew)

    db.commit()
    log.info(
        "Runtime seed complete — %d tools, %d agents, %d crews",
        len(TOOLS), len(AGENTS), len(CREWS),
    )
