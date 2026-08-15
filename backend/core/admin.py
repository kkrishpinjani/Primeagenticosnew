"""Django admin over the existing tables.

The models are unmanaged, so admin is a read/write UI over rows that already
exist — it cannot alter the schema. This is the one capability the FastAPI
service never had.
"""

from django.contrib import admin

from core import models


@admin.register(models.Agent)
class AgentAdmin(admin.ModelAdmin):
    list_display = ("name", "role", "llm_model", "status", "executions", "success_rate")
    list_filter = ("status", "llm_provider", "engine")
    search_fields = ("name", "agent_id", "role", "description")


@admin.register(models.Tool)
class ToolAdmin(admin.ModelAdmin):
    list_display = ("name", "category", "status", "health", "invocations", "avg_latency_ms")
    list_filter = ("category", "status", "health")
    search_fields = ("name", "tool_id")


@admin.register(models.Workflow)
class WorkflowAdmin(admin.ModelAdmin):
    list_display = ("name", "trigger", "status", "is_enabled", "executions")
    list_filter = ("status", "trigger", "is_enabled")
    search_fields = ("name", "workflow_id")


@admin.register(models.WorkflowRun)
class WorkflowRunAdmin(admin.ModelAdmin):
    list_display = ("run_id", "workflow", "status", "duration_ms", "started_at")
    list_filter = ("status", "trigger")
    search_fields = ("run_id",)


@admin.register(models.AgentRun)
class AgentRunAdmin(admin.ModelAdmin):
    list_display = ("run_id", "agent", "success", "duration_ms", "tokens_used", "created_at")
    list_filter = ("success",)
    search_fields = ("run_id",)


@admin.register(models.User)
class UserAdmin(admin.ModelAdmin):
    list_display = ("email", "full_name", "role", "organization", "is_active", "last_login_at")
    list_filter = ("is_active", "is_superuser")
    search_fields = ("email", "full_name")
    # A bcrypt hash is not editable by hand; showing it invites someone to try.
    exclude = ("hashed_password",)


@admin.register(models.Approval)
class ApprovalAdmin(admin.ModelAdmin):
    list_display = ("title", "requester", "status", "priority", "risk_score", "created_at")
    list_filter = ("status", "priority", "category")
    search_fields = ("title", "approval_id", "requester")


@admin.register(models.KnowledgeBase)
class KnowledgeBaseAdmin(admin.ModelAdmin):
    list_display = ("name", "provider", "embedding_model", "status", "created_at")
    list_filter = ("provider", "status")
    search_fields = ("name", "knowledge_base_id")


# Registered with defaults — useful to browse, not worth a custom class each.
for model in (
    models.Organization,
    models.Role,
    models.Crew,
    models.CrewMember,
    models.KnowledgeDocument,
    models.DocumentChunk,
    models.MemoryEntry,
    models.Chatflow,
    models.RetrievalEvaluation,
    models.McpServer,
    models.RuntimeLog,
    models.RuntimeAlert,
    models.TraceSpan,
    models.EventRecord,
    models.AuditLog,
    models.ApiKey,
    models.MarketplaceListing,
):
    admin.site.register(model)

admin.site.site_header = "PrimeAgenticOS"
admin.site.site_title = "PrimeAgenticOS"
admin.site.index_title = "Operations data"
