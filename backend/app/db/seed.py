"""Idempotent demo seed — safe to run on every startup."""

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import Base, SessionLocal, engine
from app.models.user import Organization, Role, User

log = logging.getLogger(__name__)

ROLES = [
    ("admin", "Administrator", "Full control over the platform and all tenants"),
    ("operator", "Operator", "Can build, run and approve agents and workflows"),
    ("viewer", "Viewer", "Read-only access to dashboards and telemetry"),
]

ORGS = [
    ("Prime Enterprises", "prime-enterprises", "enterprise",
     "Primary demo tenant running the full agentic stack"),
    ("Northwind Logistics", "northwind", "growth",
     "Secondary tenant used for multi-tenancy demos"),
]


def _demo_users() -> list[dict]:
    return [
        {
            "email": settings.DEMO_EMAIL,
            "full_name": "Aarav Sharma",
            "password": settings.DEMO_PASSWORD,
            "job_title": "Platform Administrator",
            "role": "admin",
            "org": "prime-enterprises",
            "is_superuser": True,
        },
        {
            "email": "operator@primeagentic.ai",
            "full_name": "Meera Iyer",
            "password": "Prime@123",
            "job_title": "AI Operations Lead",
            "role": "operator",
            "org": "prime-enterprises",
            "is_superuser": False,
        },
        {
            "email": "viewer@primeagentic.ai",
            "full_name": "Rohan Desai",
            "password": "Prime@123",
            "job_title": "Compliance Analyst",
            "role": "viewer",
            "org": "northwind",
            "is_superuser": False,
        },
    ]


def seed(db: Session) -> None:
    roles: dict[str, Role] = {}
    for name, label, description in ROLES:
        role = db.scalar(select(Role).where(Role.name == name))
        if not role:
            role = Role(name=name, label=label, description=description)
            db.add(role)
        roles[name] = role

    orgs: dict[str, Organization] = {}
    for name, slug, plan, description in ORGS:
        org = db.scalar(select(Organization).where(Organization.slug == slug))
        if not org:
            org = Organization(name=name, slug=slug, plan=plan, description=description)
            db.add(org)
        orgs[slug] = org

    db.flush()

    created = 0
    for spec in _demo_users():
        if db.scalar(select(User).where(User.email == spec["email"])):
            continue
        db.add(
            User(
                email=spec["email"],
                full_name=spec["full_name"],
                hashed_password=hash_password(spec["password"]),
                job_title=spec["job_title"],
                is_superuser=spec["is_superuser"],
                role_id=roles[spec["role"]].id,
                organization_id=orgs[spec["org"]].id,
            )
        )
        created += 1

    db.commit()
    log.info("Seed complete — %d new user(s), %d roles, %d orgs", created, len(ROLES), len(ORGS))


def init_db() -> None:
    """Create tables (MVP) and load demo data."""
    # Import for the side effect of registering every model on Base.metadata,
    # otherwise create_all only sees whatever happens to have been imported.
    import app.models  # noqa: F401
    from app.db.seed_admin import seed_admin
    from app.db.seed_integration import seed_integration
    from app.db.seed_knowledge import seed_knowledge
    from app.db.seed_governance import seed_governance
    from app.db.seed_llmops import seed_llmops
    from app.db.seed_orchestration import seed_orchestration
    from app.db.seed_platform import seed_platform
    from app.db.seed_runtime import seed_runtime

    from app.db.schema_sync import sync_schema

    Base.metadata.create_all(bind=engine)
    # create_all skips existing tables, so a model that gained a column since
    # the database was created would otherwise fail every query against it.
    sync_schema(engine)

    with SessionLocal() as db:
        seed(db)
        # After `seed`: grants attach to the roles it creates, and the default
        # tenant adopts the organisations it creates.
        seed_admin(db)
        seed_runtime(db)
        # Depends on runtime seed: workflow nodes reference agent/crew/tool ids.
        seed_orchestration(db)
        # Embeds each memory as it is written, so needs the model server up.
        seed_knowledge(db)
        seed_platform(db)
        # After `seed_platform`: both write marketplace listings, and this one
        # adds the Sprint 7 asset types alongside the original four kinds.
        seed_integration(db)
        seed_llmops(db)
        # After seed_llmops: opens a real approval gate per registered model.
        seed_governance(db)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    init_db()
    print(f"Seeded. Log in with {settings.DEMO_EMAIL} / {settings.DEMO_PASSWORD}")
