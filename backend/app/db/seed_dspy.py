"""Demo seed for the DSPy pillar — real programs, signatures and datasets.

Idempotent: keyed on program/dataset name, so re-running never duplicates
rows. Unlike `seed_dify.py` (which only registers a connection when a real
external instance answers), a DSPy program needs no external service — it is
a real, runnable object the moment it is created, same as `seed_runtime.py`'s
demo agents/crews. What is *not* seeded here is any `DspyExecution`/
`DspyEvaluationRun`/`DspyOptimizationRun` row: those only exist once a program
has genuinely been run, evaluated or optimized against the real `.venv-dspy`
sidecar — never fabricated.

Not wired into `app/db/seed.py::init_db()`, same accepted pattern every
sprint from ~13 onward follows (see `seed_dify.py`'s docstring); it runs from
`smoke_sprint23.py` and the local dev bootstrap instead.
"""

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.dspy import DspyDataset, DspyProgram, DspySignature, public_id

log = logging.getLogger(__name__)

MODEL = settings.OLLAMA_DEFAULT_MODEL

PROGRAMS: list[dict] = [
    {
        "name": "Support Ticket Triage",
        "description": "Classifies an inbound support ticket into a category and urgency, and drafts a first response.",
        "moduleType": "Predict",
        "instructions": (
            "Read the customer support ticket and classify it. Category must be one of: "
            "billing, technical, account, feature-request, other. Urgency must be one of: "
            "low, medium, high, critical."
        ),
        "inputFields": [{"name": "ticket", "description": "The raw customer ticket text", "type": "str"}],
        "outputFields": [
            {"name": "category", "description": "billing|technical|account|feature-request|other", "type": "str"},
            {"name": "urgency", "description": "low|medium|high|critical", "type": "str"},
            {"name": "draft_reply", "description": "A short, empathetic first response", "type": "str"},
        ],
    },
    {
        "name": "Contract Clause Reasoner",
        "description": "Answers questions about a contract clause with explicit step-by-step reasoning before the final answer.",
        "moduleType": "ChainOfThought",
        "instructions": (
            "Given a contract clause and a question about it, reason step by step about the "
            "clause's meaning before giving a concise final answer."
        ),
        "inputFields": [
            {"name": "clause", "description": "The contract clause text", "type": "str"},
            {"name": "question", "description": "The question being asked about the clause", "type": "str"},
        ],
        "outputFields": [{"name": "answer", "description": "A concise, direct answer", "type": "str"}],
    },
]

DATASETS: list[dict] = [
    {
        "name": "Support Triage Examples",
        "description": "Labelled support tickets for evaluating and optimizing the triage program.",
        "kind": "train",
        "examples": [
            {
                "inputs": {"ticket": "I was charged twice for my subscription this month, please refund one charge."},
                "outputs": {"category": "billing", "urgency": "medium", "draft_reply": "We're sorry for the duplicate charge — we'll refund it right away."},
            },
            {
                "inputs": {"ticket": "The app crashes every time I try to export a report to PDF."},
                "outputs": {"category": "technical", "urgency": "high", "draft_reply": "Thanks for the report — we're looking into the PDF export crash now."},
            },
            {
                "inputs": {"ticket": "Our production API keys stopped working and our whole integration is down right now."},
                "outputs": {"category": "technical", "urgency": "critical", "draft_reply": "We understand this is urgent — escalating your API key issue immediately."},
            },
            {
                "inputs": {"ticket": "Could you add dark mode to the dashboard? Would love that."},
                "outputs": {"category": "feature-request", "urgency": "low", "draft_reply": "Thanks for the suggestion — we've logged dark mode as a feature request."},
            },
        ],
    },
]


def seed_dspy(db: Session) -> None:
    for spec in PROGRAMS:
        if db.scalar(select(DspyProgram).where(DspyProgram.name == spec["name"])):
            continue
        program = DspyProgram(
            program_id=public_id("dspy"),
            name=spec["name"],
            description=spec["description"],
            module_type=spec["moduleType"],
            llm_provider="ollama",
            llm_model=MODEL,
            temperature=0.0,
            max_tokens=1024,
            status="Ready",
        )
        db.add(program)
        db.flush()
        db.add(
            DspySignature(
                signature_id=public_id("sig"),
                program_pk=program.id,
                name=spec["name"],
                instructions=spec["instructions"],
                input_fields=spec["inputFields"],
                output_fields=spec["outputFields"],
            )
        )
        log.info("DSPy seed: created program '%s'.", spec["name"])

    for spec in DATASETS:
        if db.scalar(select(DspyDataset).where(DspyDataset.name == spec["name"])):
            continue
        db.add(
            DspyDataset(
                dataset_id=public_id("dspyds"),
                name=spec["name"],
                description=spec["description"],
                kind=spec["kind"],
                examples=spec["examples"],
            )
        )
        log.info("DSPy seed: created dataset '%s'.", spec["name"])

    db.commit()
