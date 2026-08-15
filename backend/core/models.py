"""Django ORM mapping over the existing PrimeAgenticOS schema.

Every model here is `managed = False` on purpose. The tables already exist and
hold real data; SQLAlchemy created them and, until the migration is finished,
still owns their shape. Unmanaged means `migrate` will never CREATE, ALTER or
DROP any of them — Django reads and writes rows, and cannot rewrite the schema
out from under the running FastAPI service.

Two mechanical differences from the generated output are deliberate:
  * `tinyint(1)` columns are BooleanField, not IntegerField, so the API emits
    real JSON booleans and matches what the frontend already parses.
  * Foreign keys keep their existing `*_pk` column names via db_column while
    exposing a normal Django attribute name.
"""

from django.db import models


class Tenant(models.Model):
    tenant_id = models.CharField(unique=True, max_length=40)
    name = models.CharField(max_length=160)
    plan = models.CharField(max_length=40)
    active = models.BooleanField()
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "tenants"

    def __str__(self) -> str:
        return self.name


class Organization(models.Model):
    name = models.CharField(max_length=120)
    slug = models.CharField(unique=True, max_length=80)
    plan = models.CharField(max_length=40)
    description = models.TextField(blank=True, null=True)
    is_active = models.BooleanField()
    tenant = models.ForeignKey(Tenant, models.DO_NOTHING, blank=True, null=True)
    created_at = models.DateTimeField()
    updated_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "organizations"

    def __str__(self) -> str:
        return self.name


class Permission(models.Model):
    permission_id = models.CharField(unique=True, max_length=80)
    resource = models.CharField(max_length=60)
    action = models.CharField(max_length=40)
    description = models.TextField()

    class Meta:
        managed = False
        db_table = "permissions"

    def __str__(self) -> str:
        return self.permission_id


class Role(models.Model):
    name = models.CharField(unique=True, max_length=40)
    label = models.CharField(max_length=80)
    description = models.TextField(blank=True, null=True)
    system_role = models.BooleanField()
    is_default = models.BooleanField()
    inherits_from = models.CharField(max_length=40, blank=True, null=True)

    # `role_permissions` is a pure join table with a composite PK, the shape
    # ManyToManyField expects — same as `agent_tools` on Agent above.
    permissions = models.ManyToManyField(
        Permission, db_table="role_permissions", related_name="roles"
    )

    class Meta:
        managed = False
        db_table = "roles"

    def __str__(self) -> str:
        return self.label


class User(models.Model):
    """The application's own user table — not django.contrib.auth.User.

    Passwords are bcrypt hashes written by the FastAPI service, so
    `core.authentication` verifies them with bcrypt directly rather than
    through Django's password hashers.
    """

    email = models.CharField(unique=True, max_length=255)
    full_name = models.CharField(max_length=160)
    hashed_password = models.CharField(max_length=255)
    job_title = models.CharField(max_length=120, blank=True, null=True)
    avatar_url = models.CharField(max_length=500, blank=True, null=True)
    is_active = models.BooleanField()
    is_superuser = models.BooleanField()
    # Active | Inactive | Pending | Suspended | Locked. `is_active` stays the
    # authorisation gate; this is the administrative state layered over it.
    status = models.CharField(max_length=20)
    failed_login_count = models.IntegerField()
    locked_at = models.DateTimeField(blank=True, null=True)
    must_change_password = models.BooleanField()
    role = models.ForeignKey(Role, models.DO_NOTHING, blank=True, null=True)
    organization = models.ForeignKey(Organization, models.DO_NOTHING, blank=True, null=True)
    created_at = models.DateTimeField()
    updated_at = models.DateTimeField()
    last_login_at = models.DateTimeField(blank=True, null=True)

    # Additional roles beyond the primary `role` FK.
    roles = models.ManyToManyField(Role, db_table="user_roles", related_name="extra_users")

    class Meta:
        managed = False
        db_table = "users"

    def __str__(self) -> str:
        return self.email

    # DRF's request.user contract. Authentication is JWT-only, so anything
    # holding a token is by definition authenticated.
    @property
    def is_authenticated(self) -> bool:
        return True

    @property
    def is_anonymous(self) -> bool:
        return False


class Agent(models.Model):
    agent_id = models.CharField(unique=True, max_length=40)
    name = models.CharField(max_length=140)
    description = models.TextField()
    role = models.CharField(max_length=120)
    llm_provider = models.CharField(max_length=40)
    llm_model = models.CharField(max_length=80)
    temperature = models.FloatField()
    max_tokens = models.IntegerField()
    system_prompt = models.TextField()
    status = models.CharField(max_length=20)
    memory_enabled = models.BooleanField()
    graphrag_enabled = models.BooleanField()
    executions = models.IntegerField()
    avg_duration_ms = models.IntegerField()
    success_rate = models.FloatField()
    engine = models.CharField(max_length=20, blank=True, null=True)
    created_at = models.DateTimeField()
    updated_at = models.DateTimeField()

    # `agent_tools` is a pure join table — (agent_id, tool_id) composite PK, no
    # surrogate key — which is exactly the shape ManyToManyField expects, and
    # the column names already match what Django derives from the model names.
    # inspectdb guessed OneToOneField here because it can only take the first
    # column of a composite PK, which would cap each agent at a single tool.
    tools = models.ManyToManyField("Tool", db_table="agent_tools", related_name="agents")

    class Meta:
        managed = False
        db_table = "agents"

    def __str__(self) -> str:
        return self.name


class Tool(models.Model):
    tool_id = models.CharField(unique=True, max_length=40)
    name = models.CharField(max_length=120)
    description = models.TextField()
    category = models.CharField(max_length=60)
    version = models.CharField(max_length=20)
    status = models.CharField(max_length=20)
    health = models.CharField(max_length=20)
    icon = models.CharField(max_length=40)
    docs_url = models.CharField(max_length=500, blank=True, null=True)
    invocations = models.IntegerField()
    avg_latency_ms = models.IntegerField()
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "tools"

    def __str__(self) -> str:
        return self.name


class AgentRun(models.Model):
    run_id = models.CharField(unique=True, max_length=40)
    agent = models.ForeignKey(Agent, models.DO_NOTHING, db_column="agent_pk", related_name="runs")
    input = models.TextField()
    output = models.TextField()
    success = models.BooleanField()
    duration_ms = models.IntegerField()
    tool_calls = models.IntegerField()
    tokens_used = models.IntegerField()
    error = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "agent_runs"


class Crew(models.Model):
    crew_id = models.CharField(unique=True, max_length=40)
    name = models.CharField(max_length=140)
    description = models.TextField()
    manager = models.ForeignKey(
        Agent, models.DO_NOTHING, db_column="manager_pk", blank=True, null=True
    )
    execution_order = models.CharField(max_length=20)
    engine = models.CharField(max_length=20)
    shared_memory = models.BooleanField()
    workflow_binding = models.CharField(max_length=140, blank=True, null=True)
    status = models.CharField(max_length=20)
    executions = models.IntegerField()
    created_at = models.DateTimeField()
    updated_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "crews"

    def __str__(self) -> str:
        return self.name


class CrewMember(models.Model):
    crew = models.ForeignKey(Crew, models.DO_NOTHING, db_column="crew_pk", related_name="members")
    agent = models.ForeignKey(Agent, models.DO_NOTHING, db_column="agent_pk")
    role = models.CharField(max_length=120)
    position = models.IntegerField()

    class Meta:
        managed = False
        db_table = "crew_members"
        ordering = ["position"]


class Workflow(models.Model):
    workflow_id = models.CharField(unique=True, max_length=40)
    name = models.CharField(max_length=160)
    description = models.TextField()
    nodes = models.JSONField()
    edges = models.JSONField()
    trigger = models.CharField(max_length=60)
    status = models.CharField(max_length=20)
    is_enabled = models.BooleanField()
    executions = models.IntegerField()
    success_rate = models.IntegerField()
    avg_duration_ms = models.IntegerField()
    engine = models.CharField(max_length=20, blank=True, null=True)
    created_at = models.DateTimeField()
    updated_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "workflows"

    def __str__(self) -> str:
        return self.name


class WorkflowRun(models.Model):
    run_id = models.CharField(unique=True, max_length=40)
    workflow = models.ForeignKey(
        Workflow, models.DO_NOTHING, db_column="workflow_pk", related_name="runs"
    )
    status = models.CharField(max_length=24)
    trigger = models.CharField(max_length=60)
    input = models.TextField()
    steps = models.JSONField()
    current_node = models.CharField(max_length=80, blank=True, null=True)
    duration_ms = models.IntegerField()
    error = models.TextField(blank=True, null=True)
    started_at = models.DateTimeField()
    finished_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        managed = False
        db_table = "workflow_runs"


class Approval(models.Model):
    approval_id = models.CharField(unique=True, max_length=40)
    title = models.CharField(max_length=200)
    description = models.TextField()
    requester = models.CharField(max_length=160)
    category = models.CharField(max_length=60)
    status = models.CharField(max_length=20)
    priority = models.CharField(max_length=20)
    risk_score = models.IntegerField()
    payload = models.JSONField()
    run_id = models.CharField(max_length=40, blank=True, null=True)
    node_id = models.CharField(max_length=80, blank=True, null=True)
    decided_by = models.CharField(max_length=160, blank=True, null=True)
    decided_at = models.DateTimeField(blank=True, null=True)
    decision_note = models.TextField(blank=True, null=True)
    sla_due_at = models.DateTimeField(blank=True, null=True)
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "approvals"


class KnowledgeBase(models.Model):
    knowledge_base_id = models.CharField(unique=True, max_length=40)
    name = models.CharField(max_length=160)
    description = models.TextField()
    provider = models.CharField(max_length=20)
    embedding_model = models.CharField(max_length=120)
    vector_store = models.CharField(max_length=60)
    status = models.CharField(max_length=20)
    chunk_size = models.IntegerField()
    chunk_overlap = models.IntegerField()
    created_by = models.CharField(max_length=160)
    created_at = models.DateTimeField()
    updated_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "knowledge_bases"

    def __str__(self) -> str:
        return self.name


class KnowledgeDocument(models.Model):
    document_id = models.CharField(unique=True, max_length=40)
    kb = models.ForeignKey(
        KnowledgeBase, models.DO_NOTHING, db_column="kb_pk", related_name="documents"
    )
    filename = models.CharField(max_length=400)
    content_type = models.CharField(max_length=120)
    size_bytes = models.IntegerField()
    status = models.CharField(max_length=20)
    error = models.TextField(blank=True, null=True)
    chunk_count = models.IntegerField()
    embedded_count = models.IntegerField()
    text = models.TextField()
    uploaded_by = models.CharField(max_length=160)
    uploaded_at = models.DateTimeField()
    indexed_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        managed = False
        db_table = "knowledge_documents"


class DocumentChunk(models.Model):
    chunk_id = models.CharField(unique=True, max_length=40)
    document = models.ForeignKey(
        KnowledgeDocument, models.DO_NOTHING, db_column="document_pk", related_name="chunks"
    )
    chunk_index = models.IntegerField()
    text = models.TextField()
    token_count = models.IntegerField()
    memory_id = models.CharField(max_length=40, blank=True, null=True)
    meta = models.JSONField()
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "document_chunks"
        ordering = ["chunk_index"]


class MemoryEntry(models.Model):
    memory_id = models.CharField(unique=True, max_length=40)
    kind = models.CharField(max_length=20)
    content = models.TextField()
    summary = models.CharField(max_length=400)
    source = models.CharField(max_length=160)
    agent_id = models.CharField(max_length=40, blank=True, null=True)
    tags = models.JSONField()
    meta = models.JSONField()
    embedded = models.BooleanField()
    dimensions = models.IntegerField()
    importance = models.FloatField()
    created_at = models.DateTimeField()
    accessed_at = models.DateTimeField(blank=True, null=True)
    access_count = models.IntegerField()

    class Meta:
        managed = False
        db_table = "memory_entries"


class Chatflow(models.Model):
    chatflow_id = models.CharField(unique=True, max_length=40)
    name = models.CharField(max_length=160)
    description = models.TextField()
    knowledge_base_id = models.CharField(max_length=40, blank=True, null=True)
    llm = models.CharField(max_length=120)
    temperature = models.FloatField()
    system_prompt = models.TextField()
    top_k = models.IntegerField()
    hybrid_search = models.BooleanField()
    executions = models.IntegerField()
    created_by = models.CharField(max_length=160)
    created_at = models.DateTimeField()
    updated_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "chatflows"

    def __str__(self) -> str:
        return self.name


class RetrievalEvaluation(models.Model):
    evaluation_id = models.CharField(unique=True, max_length=40)
    query = models.TextField()
    knowledge_base_id = models.CharField(max_length=40, blank=True, null=True)
    expected_ids = models.JSONField()
    retrieved_ids = models.JSONField()
    precision = models.FloatField()
    recall = models.FloatField()
    mrr = models.FloatField()
    ndcg = models.FloatField()
    latency_ms = models.IntegerField()
    top_k = models.IntegerField()
    hybrid = models.BooleanField()
    judged = models.BooleanField()
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "retrieval_evaluations"


class McpServer(models.Model):
    server_id = models.CharField(unique=True, max_length=40)
    name = models.CharField(max_length=120)
    description = models.TextField()
    transport = models.CharField(max_length=20)
    url = models.CharField(max_length=500)
    command = models.CharField(max_length=500)
    auth_token = models.CharField(max_length=500)
    status = models.CharField(max_length=20)
    last_error = models.TextField(blank=True, null=True)
    enabled = models.BooleanField()
    tool_count = models.IntegerField()
    discovered_tools = models.JSONField()
    created_by = models.CharField(max_length=160)
    created_at = models.DateTimeField()
    last_seen_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        managed = False
        db_table = "mcp_servers"

    def __str__(self) -> str:
        return self.name


class RuntimeLog(models.Model):
    log_id = models.CharField(unique=True, max_length=40)
    run_id = models.CharField(max_length=40)
    level = models.CharField(max_length=10)
    component = models.CharField(max_length=80)
    message = models.TextField()
    details = models.JSONField()
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "runtime_logs"


class RuntimeAlert(models.Model):
    alert_id = models.CharField(unique=True, max_length=40)
    severity = models.CharField(max_length=16)
    title = models.CharField(max_length=200)
    description = models.TextField()
    source = models.CharField(max_length=80)
    fingerprint = models.CharField(max_length=120)
    run_id = models.CharField(max_length=40, blank=True, null=True)
    workflow_id = models.CharField(max_length=40, blank=True, null=True)
    acknowledged = models.BooleanField()
    acknowledged_by = models.CharField(max_length=160, blank=True, null=True)
    acknowledged_at = models.DateTimeField(blank=True, null=True)
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "runtime_alerts"


class TraceSpan(models.Model):
    span_id = models.CharField(unique=True, max_length=40)
    parent_span_id = models.CharField(max_length=40, blank=True, null=True)
    run_id = models.CharField(max_length=40)
    operation = models.CharField(max_length=160)
    component = models.CharField(max_length=80)
    node_id = models.CharField(max_length=80, blank=True, null=True)
    status = models.CharField(max_length=24)
    duration_ms = models.IntegerField()
    span_metadata = models.JSONField()
    started_at = models.DateTimeField()
    finished_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        managed = False
        db_table = "trace_spans"


class EventRecord(models.Model):
    event_id = models.CharField(unique=True, max_length=40)
    channel = models.CharField(max_length=40)
    level = models.CharField(max_length=16)
    source = models.CharField(max_length=80)
    message = models.TextField()
    meta = models.JSONField()
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "event_records"


class AuditLog(models.Model):
    event_id = models.CharField(unique=True, max_length=40)
    actor = models.CharField(max_length=160)
    action = models.CharField(max_length=80)
    target = models.CharField(max_length=200)
    outcome = models.CharField(max_length=20)
    detail = models.TextField()
    meta = models.JSONField()
    # Sprint 6 split of `target`. `target` is still written, so rows created
    # before the split keep rendering.
    resource = models.CharField(max_length=60)
    resource_id = models.CharField(max_length=120)
    ip_address = models.CharField(max_length=64, blank=True, null=True)
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "audit_logs"


class ApiKey(models.Model):
    key_id = models.CharField(unique=True, max_length=40)
    name = models.CharField(max_length=140)
    key_hash = models.CharField(max_length=255)
    prefix = models.CharField(max_length=16)
    scopes = models.JSONField()
    owner = models.ForeignKey(User, models.DO_NOTHING, blank=True, null=True)
    revoked = models.BooleanField()
    last_used_at = models.DateTimeField(blank=True, null=True)
    expires_at = models.DateTimeField(blank=True, null=True)
    rotated_at = models.DateTimeField(blank=True, null=True)
    usage_count = models.IntegerField()
    created_by = models.CharField(max_length=160)
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "api_keys"


class UserSession(models.Model):
    """Server-side session. `active` is what authentication checks."""

    session_id = models.CharField(unique=True, max_length=40)
    user = models.ForeignKey(User, models.DO_NOTHING, blank=True, null=True)
    ip_address = models.CharField(max_length=64)
    device = models.CharField(max_length=120)
    browser = models.CharField(max_length=120)
    user_agent = models.CharField(max_length=500)
    location = models.CharField(max_length=160, blank=True, null=True)
    active = models.BooleanField()
    created_at = models.DateTimeField()
    last_seen_at = models.DateTimeField(blank=True, null=True)
    expires_at = models.DateTimeField()
    ended_at = models.DateTimeField(blank=True, null=True)
    ended_by = models.CharField(max_length=160, blank=True, null=True)

    class Meta:
        managed = False
        db_table = "user_sessions"


class LoginHistory(models.Model):
    login_id = models.CharField(unique=True, max_length=40)
    user = models.ForeignKey(User, models.DO_NOTHING, blank=True, null=True)
    email = models.CharField(max_length=255)
    ip_address = models.CharField(max_length=64)
    user_agent = models.CharField(max_length=500)
    location = models.CharField(max_length=160, blank=True, null=True)
    success = models.BooleanField()
    reason = models.CharField(max_length=200, blank=True, null=True)
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "login_history"


class SecurityEvent(models.Model):
    event_id = models.CharField(unique=True, max_length=40)
    severity = models.CharField(max_length=16)
    category = models.CharField(max_length=24)
    title = models.CharField(max_length=200)
    description = models.TextField()
    fingerprint = models.CharField(max_length=160)
    meta = models.JSONField()
    acknowledged = models.BooleanField()
    acknowledged_by = models.CharField(max_length=160, blank=True, null=True)
    acknowledged_at = models.DateTimeField(blank=True, null=True)
    created_at = models.DateTimeField()
    updated_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "security_events"

    def __str__(self) -> str:
        return self.title


class PlatformSetting(models.Model):
    key = models.CharField(unique=True, max_length=120)
    category = models.CharField(max_length=60)
    value = models.TextField()
    value_type = models.CharField(max_length=20)
    description = models.TextField()
    editable = models.BooleanField()
    secret = models.BooleanField()
    restart_required = models.BooleanField()
    updated_by = models.CharField(max_length=160, blank=True, null=True)
    updated_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "platform_settings"

    def __str__(self) -> str:
        return self.key


class License(models.Model):
    license_id = models.CharField(unique=True, max_length=40)
    edition = models.CharField(max_length=20)
    issued_to = models.CharField(max_length=160)
    max_users = models.IntegerField()
    max_agents = models.IntegerField()
    max_workflows = models.IntegerField()
    expires_at = models.DateTimeField(blank=True, null=True)
    active = models.BooleanField()
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "licenses"


class MarketplaceListing(models.Model):
    listing_id = models.CharField(unique=True, max_length=40)
    kind = models.CharField(max_length=20)
    name = models.CharField(max_length=160)
    summary = models.CharField(max_length=400)
    description = models.TextField()
    publisher = models.CharField(max_length=160)
    version = models.CharField(max_length=20)
    category = models.CharField(max_length=60)
    tags = models.JSONField()
    icon = models.CharField(max_length=40)
    rating = models.FloatField()
    ratings_count = models.IntegerField()
    downloads = models.IntegerField()
    verified = models.BooleanField()
    payload = models.JSONField()
    installed = models.BooleanField()
    created_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = "marketplace_listings"

    def __str__(self) -> str:
        return self.name
