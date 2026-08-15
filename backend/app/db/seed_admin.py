"""Administration reference data: permissions, settings, licence and tenant.

Idempotent, like every other seed here — it may run on each startup.

Two rules this file follows deliberately:

* **Reference data only.** The permission catalogue, the settings registry and
  the licence record are the platform's own definitions, not sample content.
  Nothing here invents activity: no fake sessions, no synthetic login history,
  no pre-acknowledged security events. Those tables stay empty until real use
  fills them, so an empty Security Dashboard means "nothing has happened yet"
  rather than "here is some plausible-looking data".

* **Existing rows are never overwritten.** Settings carry an operator's edits,
  so a second run only inserts what is missing. Only `description` is refreshed,
  because that is the platform's text rather than the operator's.
"""

import logging

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import settings as app_settings
from app.models.admin import License, Permission, PlatformSetting, Tenant
from app.models.agent import public_id
from app.models.platform import AuditLog
from app.models.user import Organization, Role

log = logging.getLogger(__name__)


# (resource, action, description)
PERMISSIONS: list[tuple[str, str, str]] = [
    ("agents", "read", "View agents and their configuration"),
    ("agents", "write", "Create and edit agents"),
    ("agents", "delete", "Delete agents"),
    ("agents", "execute", "Run an agent"),
    ("tools", "read", "View the tool catalogue"),
    ("tools", "write", "Register and configure tools"),
    ("tools", "execute", "Invoke a tool directly"),
    ("crews", "read", "View crews and their members"),
    ("crews", "write", "Create and edit crews"),
    ("crews", "execute", "Run a crew"),
    ("workflows", "read", "View workflows and run history"),
    ("workflows", "write", "Create and edit workflows"),
    ("workflows", "delete", "Delete workflows"),
    ("workflows", "execute", "Run a workflow"),
    ("approvals", "read", "View the approval queue"),
    ("approvals", "decide", "Approve, reject or escalate a request"),
    ("knowledge", "read", "Search knowledge bases and read documents"),
    ("knowledge", "write", "Upload documents and manage knowledge bases"),
    ("knowledge", "delete", "Delete documents and knowledge bases"),
    ("memory", "read", "Read the memory store"),
    ("memory", "write", "Write and re-embed memory entries"),
    ("graph", "read", "Query the knowledge graph"),
    ("graph", "write", "Create graph entities and relationships"),
    ("runtime", "read", "View executions, traces and logs"),
    ("runtime", "operate", "Cancel and retry executions, acknowledge alerts"),
    ("monitoring", "read", "View platform monitoring and metrics"),
    ("marketplace", "read", "Browse the marketplace"),
    ("marketplace", "install", "Install a marketplace listing"),
    ("marketplace", "publish", "Publish an asset to the marketplace"),
    ("mcp", "read", "View registered MCP servers"),
    ("mcp", "write", "Register and configure MCP servers"),
    ("users", "read", "View user accounts"),
    ("users", "write", "Create, edit and deactivate users"),
    ("users", "delete", "Delete user accounts"),
    ("roles", "read", "View roles and permissions"),
    ("roles", "write", "Create and edit roles and their grants"),
    ("apikeys", "read", "View issued API keys"),
    ("apikeys", "write", "Issue, rotate and revoke API keys"),
    ("settings", "read", "View platform configuration"),
    ("settings", "write", "Change platform configuration"),
    ("audit", "read", "Read the audit trail"),
    ("audit", "export", "Export audit records"),
    ("security", "read", "View security posture and events"),
    ("security", "operate", "Acknowledge events and terminate sessions"),
    ("tenants", "read", "View organisations and tenants"),
    ("tenants", "write", "Create and edit organisations and tenants"),
]

# Which grants each built-in role gets. 'admin' is handled separately: it
# receives everything, including permissions added by a later release.
ROLE_GRANTS: dict[str, list[str]] = {
    "operator": [
        "agents:read", "agents:write", "agents:execute",
        "tools:read", "tools:execute",
        "crews:read", "crews:write", "crews:execute",
        "workflows:read", "workflows:write", "workflows:execute",
        "approvals:read", "approvals:decide",
        "knowledge:read", "knowledge:write",
        "memory:read", "memory:write",
        "graph:read", "graph:write",
        "runtime:read", "runtime:operate",
        "monitoring:read",
        "marketplace:read", "marketplace:install",
        "mcp:read",
        "audit:read",
    ],
    "viewer": [
        "agents:read", "tools:read", "crews:read", "workflows:read",
        "approvals:read", "knowledge:read", "memory:read", "graph:read",
        "runtime:read", "monitoring:read", "marketplace:read", "mcp:read",
    ],
}


def _setting_specs() -> list[dict]:
    """The settings registry.

    Defaults come from the running configuration rather than hard-coded
    literals, so the value shown in the console is the value the process is
    actually using. `restart_required` marks the ones read from the environment
    at boot — editing those records intent; the process still needs restarting.
    """
    s = app_settings
    return [
        # ------------------------------------------------------- General
        {"key": "platform.name", "category": "General", "value": s.APP_NAME,
         "description": "Name shown in the console header and page titles."},
        {"key": "platform.environment", "category": "General", "value": s.ENVIRONMENT,
         "description": "Deployment environment label.", "editable": False},
        {"key": "platform.version", "category": "General", "value": s.APP_VERSION,
         "description": "Running platform version.", "editable": False},
        {"key": "platform.support_email", "category": "General",
         "value": "support@primeagentic.ai",
         "description": "Address shown to users when an action needs an administrator."},

        # ------------------------------------------------------- Security
        {"key": "security.session_timeout_minutes", "category": "Security",
         "value": str(s.ACCESS_TOKEN_EXPIRE_MINUTES), "value_type": "number",
         "description": "Minutes before an access token expires.",
         "restart_required": True},
        {"key": "security.refresh_token_days", "category": "Security",
         "value": str(s.REFRESH_TOKEN_EXPIRE_DAYS), "value_type": "number",
         "description": "Days a refresh token — and its session — stays valid.",
         "restart_required": True},
        {"key": "security.failed_login_threshold", "category": "Security",
         "value": "5", "value_type": "number",
         "description": "Failed attempts within 15 minutes before an account locks."},
        {"key": "security.require_mfa", "category": "Security",
         "value": "false", "value_type": "boolean",
         "description": "Reserved: no MFA provider is integrated yet.",
         "editable": False},
        {"key": "security.audit_retention_days", "category": "Security",
         "value": "365", "value_type": "number",
         "description": "How long audit records are kept before pruning."},

        # ------------------------------------------------ Authentication
        {"key": "auth.oidc_issuer", "category": "Authentication",
         "value": s.OIDC_ISSUER,
         "description": "OIDC issuer URL. Empty disables single sign-on.",
         "restart_required": True},
        {"key": "auth.oidc_client_id", "category": "Authentication",
         "value": s.OIDC_CLIENT_ID, "description": "OIDC client identifier.",
         "restart_required": True},
        {"key": "auth.oidc_client_secret", "category": "Authentication",
         "value": s.OIDC_CLIENT_SECRET, "value_type": "secret", "secret": True,
         "description": "OIDC client secret. Write-only — never returned.",
         "restart_required": True},
        {"key": "auth.oidc_auto_provision", "category": "Authentication",
         "value": str(s.OIDC_AUTO_PROVISION).lower(), "value_type": "boolean",
         "description": "Create a local account on first successful sign-in."},
        {"key": "auth.default_role", "category": "Authentication",
         "value": s.OIDC_DEFAULT_ROLE,
         "description": "Role assigned to a newly provisioned account."},

        # -------------------------------------------------- LLM providers
        {"key": "llm.provider", "category": "LLM Providers", "value": s.LLM_PROVIDER,
         "description": "Default provider for new agents.", "restart_required": True},
        {"key": "llm.ollama_base_url", "category": "LLM Providers",
         "value": s.OLLAMA_BASE_URL, "description": "Ollama endpoint.",
         "restart_required": True},
        {"key": "llm.default_model", "category": "LLM Providers",
         "value": s.OLLAMA_DEFAULT_MODEL, "description": "Model used when none is chosen."},
        {"key": "llm.embed_model", "category": "LLM Providers",
         "value": s.OLLAMA_EMBED_MODEL, "description": "Embedding model for the knowledge layer."},
        {"key": "llm.anthropic_api_key", "category": "LLM Providers",
         "value": s.ANTHROPIC_API_KEY, "value_type": "secret", "secret": True,
         "description": "Anthropic API key. Write-only.", "restart_required": True},
        {"key": "llm.openai_api_key", "category": "LLM Providers",
         "value": s.OPENAI_API_KEY, "value_type": "secret", "secret": True,
         "description": "OpenAI API key. Write-only.", "restart_required": True},
        {"key": "llm.cost_per_1k_tokens", "category": "LLM Providers",
         "value": str(s.LLM_COST_PER_1K_TOKENS), "value_type": "number",
         "description": "USD per 1,000 tokens, used to cost executions. 0 for local models."},

        # ------------------------------------------------------- Runtime
        {"key": "runtime.llm_timeout_seconds", "category": "Runtime",
         "value": str(s.LLM_TIMEOUT_SECONDS), "value_type": "number",
         "description": "Seconds before a model call is abandoned."},
        {"key": "runtime.max_tool_iterations", "category": "Runtime",
         "value": str(s.LLM_MAX_TOOL_ITERATIONS), "value_type": "number",
         "description": "Tool-call rounds allowed before a run is halted."},
        {"key": "runtime.celery_enabled", "category": "Runtime",
         "value": str(s.CELERY_ENABLED).lower(), "value_type": "boolean",
         "description": "Hand workflow execution to a Celery worker.",
         "restart_required": True},
        {"key": "runtime.max_concurrent_runs", "category": "Runtime",
         "value": "10", "value_type": "number",
         "description": "Executions allowed to run at once."},

        # ------------------------------------------------------- Storage
        {"key": "storage.qdrant_url", "category": "Storage", "value": s.QDRANT_URL,
         "description": "Qdrant endpoint for vector search.", "restart_required": True},
        {"key": "storage.qdrant_collection", "category": "Storage",
         "value": s.QDRANT_COLLECTION,
         "description": "Collection this platform owns. Never point at another project's.",
         "restart_required": True},
        {"key": "storage.neo4j_uri", "category": "Storage", "value": s.NEO4J_URI,
         "description": "Neo4j bolt endpoint for the knowledge graph.",
         "restart_required": True},
        {"key": "storage.redis_url", "category": "Storage", "value": s.REDIS_URL,
         "description": "Redis endpoint for the task queue.", "restart_required": True},
        {"key": "storage.max_upload_mb", "category": "Storage", "value": "50",
         "value_type": "number", "description": "Largest document accepted for ingestion."},

        # ---------------------------------------------------------- Email
        {"key": "email.smtp_host", "category": "Email", "value": "",
         "description": "SMTP host. Empty disables outbound email."},
        {"key": "email.smtp_port", "category": "Email", "value": "587",
         "value_type": "number", "description": "SMTP port."},
        {"key": "email.smtp_username", "category": "Email", "value": "",
         "description": "SMTP username."},
        {"key": "email.smtp_password", "category": "Email", "value": "",
         "value_type": "secret", "secret": True, "description": "SMTP password. Write-only."},
        {"key": "email.from_address", "category": "Email", "value": "",
         "description": "Address invitations and alerts are sent from."},
        {"key": "email.use_tls", "category": "Email", "value": "true",
         "value_type": "boolean", "description": "Negotiate STARTTLS."},

        # -------------------------------------------------- Feature flags
        {"key": "features.marketplace", "category": "Feature Flags", "value": "true",
         "value_type": "boolean", "description": "Show the marketplace."},
        {"key": "features.graphrag", "category": "Feature Flags", "value": "true",
         "value_type": "boolean", "description": "Enable GraphRAG retrieval."},
        {"key": "features.mcp_servers", "category": "Feature Flags", "value": "true",
         "value_type": "boolean", "description": "Allow MCP server registration."},
        {"key": "features.approvals", "category": "Feature Flags", "value": "true",
         "value_type": "boolean", "description": "Enable the human approval queue."},
        {"key": "features.self_registration", "category": "Feature Flags", "value": "false",
         "value_type": "boolean", "description": "Let users create their own accounts."},

        # ------------------------------------------------------- Backups
        {"key": "backup.enabled", "category": "Backup", "value": "false",
         "value_type": "boolean",
         "description": "Reserved: no scheduler is wired in yet.", "editable": False},
        {"key": "backup.schedule_cron", "category": "Backup", "value": "0 2 * * *",
         "description": "Cron expression for the nightly backup window."},
        {"key": "backup.retention_days", "category": "Backup", "value": "30",
         "value_type": "number", "description": "Days a backup is kept."},
    ]


def seed_admin(db: Session) -> None:
    _seed_permissions(db)
    _seed_role_grants(db)
    _seed_tenant(db)
    _seed_settings(db)
    _seed_license(db)
    _backfill_audit_resources(db)
    db.commit()


def _backfill_audit_resources(db: Session) -> None:
    """Populate `resource`/`resource_id` on rows written before the split.

    The read path can derive both from `action` and `target`, but deriving is
    not enough on its own: the resource *filter* is built from the distinct
    stored values, so on a database whose audit history predates Sprint 6 the
    dropdown would come up empty while every row still displayed a resource.
    Backfilling once keeps the stored data, the filter and the display in
    agreement instead of computing the same thing in three places.

    Idempotent — only rows with an empty resource are touched.
    """
    from app.schemas.admin import _RESOURCE_ALIASES, derive_resource

    # Also re-normalises rows whose stored resource is a legacy alias, so an
    # earlier backfill that predates the alias map heals itself rather than
    # leaving 'apikey' and 'api_key' in the dropdown as separate options.
    stale = list(
        db.scalars(
            select(AuditLog).where(
                or_(AuditLog.resource == "", AuditLog.resource.in_(list(_RESOURCE_ALIASES)))
            )
        )
    )
    if not stale:
        return

    for row in stale:
        row.resource = derive_resource(row.action)
        if not row.resource_id:
            row.resource_id = row.target or ""
    db.flush()
    log.info("Backfilled resource on %d historical audit row(s)", len(stale))


def _seed_permissions(db: Session) -> None:
    existing = {p.permission_id for p in db.scalars(select(Permission))}
    added = 0
    for resource, action, description in PERMISSIONS:
        pid = f"{resource}:{action}"
        if pid in existing:
            continue
        db.add(
            Permission(
                permission_id=pid, resource=resource, action=action, description=description
            )
        )
        added += 1
    if added:
        db.flush()
        log.info("Seeded %d permission(s)", added)


def _seed_role_grants(db: Session) -> None:
    all_permissions = {p.permission_id: p for p in db.scalars(select(Permission))}

    for role in db.scalars(select(Role)):
        # Mark the three built-ins as system roles so they cannot be deleted.
        if role.name in {"admin", "operator", "viewer"}:
            role.system_role = True

        if role.name == "admin":
            # Always the full set, so a permission added by a later release is
            # not silently withheld from administrators.
            role.permissions = list(all_permissions.values())
        elif role.name in ROLE_GRANTS and not role.permissions:
            # Only on first seed: an operator may have since tailored these.
            role.permissions = [
                all_permissions[pid] for pid in ROLE_GRANTS[role.name] if pid in all_permissions
            ]

    viewer = db.scalar(select(Role).where(Role.name == "viewer"))
    if viewer and not db.scalar(select(Role).where(Role.is_default.is_(True))):
        viewer.is_default = True
    db.flush()


def _seed_tenant(db: Session) -> None:
    """One tenant covering the existing organisations.

    Organisations predate tenants, so they are adopted into the default tenant
    rather than left dangling — otherwise the tenant view would show a tenant
    with no members while every organisation reported no tenant.
    """
    tenant = db.scalar(select(Tenant))
    if not tenant:
        tenant = Tenant(
            tenant_id=public_id("tnt"),
            name="Prime Enterprises",
            plan="Enterprise",
            active=True,
        )
        db.add(tenant)
        db.flush()

    for org in db.scalars(select(Organization).where(Organization.tenant_id.is_(None))):
        org.tenant_id = tenant.id
    db.flush()


def _seed_settings(db: Session) -> None:
    existing = {s.key: s for s in db.scalars(select(PlatformSetting))}
    added = 0
    for spec in _setting_specs():
        current = existing.get(spec["key"])
        if current:
            # Refresh only the platform's own copy; the value belongs to the
            # operator once they have touched it.
            current.description = spec.get("description", current.description)
            current.category = spec.get("category", current.category)
            continue
        db.add(
            PlatformSetting(
                key=spec["key"],
                category=spec.get("category", "General"),
                value=spec.get("value", "") or "",
                value_type=spec.get("value_type", "string"),
                description=spec.get("description", ""),
                editable=spec.get("editable", True),
                secret=spec.get("secret", False),
                restart_required=spec.get("restart_required", False),
            )
        )
        added += 1
    if added:
        db.flush()
        log.info("Seeded %d platform setting(s)", added)


def _seed_license(db: Session) -> None:
    if db.scalar(select(License)):
        return
    db.add(
        License(
            license_id=public_id("lic"),
            edition="Enterprise",
            issued_to="Prime Enterprises",
            # Generous rather than restrictive: this is a development licence,
            # and a limit that blocks ordinary use would be a bug, not a policy.
            max_users=100,
            max_agents=500,
            max_workflows=500,
            expires_at=None,
            active=True,
        )
    )
    db.flush()
    log.info("Seeded default licence record")
