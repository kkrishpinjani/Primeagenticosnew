"""Marketplace, administration and audit services."""

import logging
import secrets
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import hash_password, verify_password
from app.core.tenant import scoped
from app.models.agent import Agent, Crew, CrewMember, Tool, public_id
from app.models.platform import ApiKey, AuditLog, MarketplaceListing
from app.models.user import Organization, Role, User
from app.models.workflow import Workflow
from app.services.event_bus import event_bus

log = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


# ---------------------------------------------------------------- Audit
def record_audit(
    db: Session,
    *,
    actor: str,
    action: str,
    target: str = "",
    outcome: str = "success",
    detail: str = "",
    meta: dict | None = None,
) -> AuditLog:
    entry = AuditLog(
        event_id=public_id("evt"),
        actor=actor,
        action=action,
        target=target,
        outcome=outcome,
        detail=detail,
        meta=meta or {},
    )
    db.add(entry)
    db.commit()
    event_bus.publish(
        f"{actor} · {action} {target}".strip(),
        channel="audit",
        level="warning" if outcome != "success" else "info",
        source=actor,
    )
    return entry


class MarketplaceService:
    def list_listings(
        self, db: Session, kind: str | None = None, q: str | None = None
    ) -> list[MarketplaceListing]:
        stmt = select(MarketplaceListing).order_by(MarketplaceListing.downloads.desc())
        if kind and kind != "all":
            stmt = stmt.where(MarketplaceListing.kind == kind)
        if q:
            like = f"%{q.strip()}%"
            stmt = stmt.where(MarketplaceListing.name.ilike(like))
        return list(db.scalars(stmt))

    def counts(self, db: Session) -> dict[str, int]:
        rows = db.execute(
            select(MarketplaceListing.kind, func.count()).group_by(MarketplaceListing.kind)
        ).all()
        counts = {"agent": 0, "tool": 0, "workflow": 0, "crew": 0}
        for kind, total in rows:
            counts[kind] = total
        counts["all"] = sum(counts.values())
        return counts

    def get(self, db: Session, listing_id: str) -> MarketplaceListing:
        item = db.scalar(
            select(MarketplaceListing).where(MarketplaceListing.listing_id == listing_id)
        )
        if not item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Listing '{listing_id}' was not found",
            )
        return item

    def install(self, db: Session, listing_id: str, actor: str) -> dict:
        """Materialise a listing into a real, runnable asset."""
        listing = self.get(db, listing_id)
        payload = listing.payload or {}

        if listing.kind == "agent":
            if db.scalar(select(Agent).where(Agent.name == listing.name)):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"An agent named '{listing.name}' already exists.",
                )
            tool_names = payload.get("tools", [])
            tools = list(db.scalars(select(Tool).where(Tool.name.in_(tool_names))))
            agent = Agent(
                agent_id=public_id("agt"),
                name=listing.name,
                role=payload.get("role", "Specialist"),
                description=listing.summary,
                llm_provider="ollama",
                llm_model=payload.get("model", "qwen2.5:7b"),
                temperature=payload.get("temperature", 0.3),
                max_tokens=payload.get("maxTokens", 4096),
                system_prompt=payload.get("systemPrompt", ""),
                memory_enabled=payload.get("memory", True),
                graphrag_enabled=payload.get("graphrag", False),
            )
            agent.tools = tools
            db.add(agent)
            created, name = "agent", agent.name

        elif listing.kind == "workflow":
            if db.scalar(select(Workflow).where(Workflow.name == listing.name)):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"A workflow named '{listing.name}' already exists.",
                )
            wf = Workflow(
                workflow_id=public_id("wf"),
                name=listing.name,
                description=listing.summary,
                trigger=payload.get("trigger", "manual"),
                nodes=payload.get("nodes", []),
                edges=payload.get("edges", []),
                status="Draft",
            )
            db.add(wf)
            created, name = "workflow", wf.name

        elif listing.kind == "crew":
            if db.scalar(select(Crew).where(Crew.name == listing.name)):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"A crew named '{listing.name}' already exists.",
                )
            crew = Crew(
                crew_id=public_id("crew"),
                name=listing.name,
                description=listing.summary,
                execution_order=payload.get("executionOrder", "sequential"),
            )
            for position, member_name in enumerate(payload.get("members", [])):
                agent = db.scalar(select(Agent).where(Agent.name == member_name))
                if agent:
                    crew.members.append(
                        CrewMember(agent_pk=agent.id, role="Worker", position=position)
                    )
            db.add(crew)
            created, name = "crew", crew.name

        else:  # tool
            existing = db.scalar(select(Tool).where(Tool.name == listing.name))
            if existing:
                existing.status = "Loaded"
                created, name = "tool", existing.name
            else:
                tool = Tool(
                    tool_id=public_id("tool"),
                    name=listing.name,
                    description=listing.summary,
                    category=listing.category,
                    icon=listing.icon,
                )
                db.add(tool)
                created, name = "tool", tool.name

        listing.installed = True
        listing.downloads += 1
        db.commit()

        record_audit(
            db,
            actor=actor,
            action="marketplace.install",
            target=listing.name,
            detail=f"Installed {listing.kind} '{listing.name}' v{listing.version}",
        )
        return {
            "listingId": listing.listing_id,
            "created": created,
            "name": name,
            "message": f"{listing.name} installed as a {created}.",
        }

    def publish(self, db: Session, kind: str, source_id: str, summary: str, actor: str):
        """Publish an existing asset as a listing."""
        if kind == "agent":
            src = db.scalar(select(Agent).where(Agent.agent_id == source_id))
            if not src:
                raise HTTPException(status_code=404, detail="Agent not found")
            payload = {
                "role": src.role,
                "model": src.llm_model,
                "temperature": src.temperature,
                "maxTokens": src.max_tokens,
                "systemPrompt": src.system_prompt,
                "memory": src.memory_enabled,
                "graphrag": src.graphrag_enabled,
                "tools": [t.name for t in src.tools],
            }
            name, category = src.name, src.role
        elif kind == "workflow":
            src = db.scalar(select(Workflow).where(Workflow.workflow_id == source_id))
            if not src:
                raise HTTPException(status_code=404, detail="Workflow not found")
            payload = {"trigger": src.trigger, "nodes": src.nodes, "edges": src.edges}
            name, category = src.name, "Automation"
        else:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Only agents and workflows can be published from here.",
            )

        if db.scalar(select(MarketplaceListing).where(MarketplaceListing.name == name)):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"'{name}' is already listed.",
            )

        listing = MarketplaceListing(
            listing_id=public_id("mkt"),
            kind=kind,
            name=name,
            summary=summary or getattr(src, "description", "")[:400],
            description=getattr(src, "description", ""),
            publisher=actor,
            category=category,
            rating=0.0,
            ratings_count=0,
            payload=payload,
            installed=True,
        )
        db.add(listing)
        db.commit()
        db.refresh(listing)

        record_audit(
            db, actor=actor, action="marketplace.publish", target=name,
            detail=f"Published {kind} '{name}'",
        )
        return listing


class AdminService:
    # ------------------------------------------------------------- users
    def users(self, db: Session) -> list[User]:
        # Scoped to the caller's organisation. A superuser sees every tenant,
        # which is deliberate and recorded on the tenant context.
        stmt = scoped(select(User).order_by(User.created_at), User)
        return list(db.scalars(stmt))

    def create_user(self, db: Session, data, actor: str) -> User:
        if db.scalar(select(User).where(User.email == data.email.lower())):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{data.email} is already registered.",
            )
        role = db.scalar(select(Role).where(Role.name == data.role))
        org = (
            db.scalar(select(Organization).where(Organization.slug == data.organizationSlug))
            if data.organizationSlug
            else None
        )
        user = User(
            email=data.email.lower(),
            full_name=data.fullName,
            hashed_password=hash_password(data.password),
            job_title=data.jobTitle or None,
            role_id=role.id if role else None,
            organization_id=org.id if org else None,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        record_audit(db, actor=actor, action="user.create", target=user.email)
        return user

    def update_user(self, db: Session, user_id: int, data, actor: str) -> User:
        user = db.get(User, user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        if data.fullName is not None:
            user.full_name = data.fullName
        if data.jobTitle is not None:
            user.job_title = data.jobTitle
        if data.isActive is not None:
            if user.is_superuser and not data.isActive:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A superuser cannot be deactivated — you would lock yourself out.",
                )
            user.is_active = data.isActive
        if data.role:
            role = db.scalar(select(Role).where(Role.name == data.role))
            if role:
                user.role_id = role.id

        db.commit()
        db.refresh(user)
        record_audit(db, actor=actor, action="user.update", target=user.email)
        return user

    def roles(self, db: Session) -> list[dict]:
        rows = db.execute(
            select(Role, func.count(User.id))
            .outerjoin(User, User.role_id == Role.id)
            .group_by(Role.id)
        ).all()
        return [
            {
                "id": role.id,
                "name": role.name,
                "label": role.label,
                "description": role.description,
                "userCount": count,
            }
            for role, count in rows
        ]

    def organizations(self, db: Session) -> list[dict]:
        rows = db.execute(
            select(Organization, func.count(User.id))
            .outerjoin(User, User.organization_id == Organization.id)
            .group_by(Organization.id)
        ).all()
        return [
            {
                "id": org.id,
                "name": org.name,
                "slug": org.slug,
                "plan": org.plan,
                "description": org.description,
                "is_active": org.is_active,
                "userCount": count,
                "created_at": org.created_at,
            }
            for org, count in rows
        ]

    # ---------------------------------------------------------- API keys
    def api_keys(self, db: Session) -> list[ApiKey]:
        return list(db.scalars(select(ApiKey).order_by(ApiKey.created_at.desc())))

    def create_api_key(self, db: Session, name: str, scopes: list[str], user: User):
        secret = f"pa_{secrets.token_urlsafe(32)}"
        key = ApiKey(
            key_id=public_id("key"),
            name=name,
            key_hash=hash_password(secret),
            prefix=secret[:11],
            scopes=scopes,
            owner_id=user.id,
        )
        db.add(key)
        db.commit()
        db.refresh(key)
        record_audit(db, actor=user.full_name, action="apikey.create", target=name)
        return key, secret

    def revoke_api_key(self, db: Session, key_id: str, actor: str) -> ApiKey:
        key = db.scalar(select(ApiKey).where(ApiKey.key_id == key_id))
        if not key:
            raise HTTPException(status_code=404, detail="API key not found")
        key.revoked = True
        db.commit()
        db.refresh(key)
        record_audit(db, actor=actor, action="apikey.revoke", target=key.name)
        return key

    def verify_api_key(self, db: Session, secret: str) -> ApiKey | None:
        """Constant-time-ish lookup by prefix, then hash check."""
        prefix = secret[:11]
        for key in db.scalars(
            select(ApiKey).where(ApiKey.prefix == prefix, ApiKey.revoked.is_(False))
        ):
            if verify_password(secret, key.key_hash):
                key.last_used_at = _now()
                db.commit()
                return key
        return None

    # ------------------------------------------------------------ audit
    def audit(self, db: Session, limit: int = 200) -> list[AuditLog]:
        return list(
            db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit))
        )

    def stats(self, db: Session) -> dict:
        count = lambda model: db.scalar(select(func.count()).select_from(model)) or 0  # noqa: E731
        active = db.scalar(
            select(func.count()).select_from(User).where(User.is_active.is_(True))
        ) or 0
        return {
            "users": count(User),
            "activeUsers": active,
            "roles": count(Role),
            "organizations": count(Organization),
            "apiKeys": db.scalar(
                select(func.count()).select_from(ApiKey).where(ApiKey.revoked.is_(False))
            ) or 0,
            "auditEvents": count(AuditLog),
        }


marketplace_service = MarketplaceService()
admin_service = AdminService()
