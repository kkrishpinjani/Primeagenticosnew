"""URL routing.

Paths mirror the FastAPI service exactly — same `/api/v1` prefix, same names —
so the frontend's NEXT_PUBLIC_API_BASE_URL needs no change.

Two ordering rules matter and are load-bearing:
  * Literal segments are registered before `<str:…>` captures, or
    `/workflows/statistics` would be swallowed by `/workflows/<workflow_id>`.
  * Every route is registered with and without a trailing slash. APPEND_SLASH
    would answer a 301, and a redirect drops the Authorization header on a
    cross-origin request.
"""

from django.contrib import admin
from django.urls import include, path

from core.views import administration as admin_v2
from core.views import agents, approvals, auth, crews, dashboard
from core.views import crewai
from core.views import dataops
from core.views import dify
from core.views import dspy
from core.views import eval_center
from core.views import finops
from core.views import governance
from core.views import integrations
from core.views import platform_engineering
from core.views import knowledge as kb
from core.views import llm, llmops, monitoring, observability, platform, promptstudio, runtime, tools, workflows
from core.views import marketplace
from core.views import n8n
from core.views import research
from core.views import security

# (route, view) — order is preserved.
API_ROUTES: list[tuple[str, object]] = [
    # ---------------------------------------------------------------- auth
    ("auth/login", auth.login),
    ("auth/refresh", auth.refresh),
    ("auth/me", auth.me),
    ("auth/logout", auth.logout),
    ("auth/sso/status", auth.sso_status),
    ("auth/sso/login", auth.sso_login),
    ("auth/sso/callback", auth.sso_callback),
    # ------------------------------------------------------- health/system
    ("health", dashboard.health),
    ("system/services", dashboard.SystemServicesView.as_view()),
    ("dashboard/overview", dashboard.DashboardOverviewView.as_view()),
    # -------------------------------------------------------------- agents
    ("agents", agents.AgentListView.as_view()),
    ("agents/<str:agent_id>/clone", agents.AgentCloneView.as_view()),
    ("agents/<str:agent_id>/enable", agents.AgentEnableView.as_view()),
    ("agents/<str:agent_id>/disable", agents.AgentDisableView.as_view()),
    ("agents/<str:agent_id>/execute", agents.AgentExecuteView.as_view()),
    ("agents/<str:agent_id>/runs", agents.AgentRunsView.as_view()),
    ("agents/<str:agent_id>/tools/<str:tool_id>", agents.AgentToolDetailView.as_view()),
    ("agents/<str:agent_id>/tools", agents.AgentToolsView.as_view()),
    ("agents/<str:agent_id>", agents.AgentDetailView.as_view()),
    # --------------------------------------------------------------- tools
    ("tools", tools.ToolListView.as_view()),
    ("tools/<str:tool_id>/execute", tools.ToolExecuteView.as_view()),
    ("tools/<str:tool_id>/toggle", tools.ToolToggleView.as_view()),
    ("tools/<str:tool_id>", tools.ToolDetailView.as_view()),
    # ---------------------------------------------------------------- crew
    ("crew", crews.CrewListView.as_view()),
    ("crew/<str:crew_id>/execute", crews.CrewExecuteView.as_view()),
    ("crew/<str:crew_id>/pause", crews.CrewPauseView.as_view()),
    ("crew/<str:crew_id>/stop", crews.CrewStopView.as_view()),
    ("crew/<str:crew_id>", crews.CrewDetailView.as_view()),
    # ----------------------------------------------------------- workflows
    ("workflows", workflows.WorkflowListView.as_view()),
    ("workflows/statistics", workflows.WorkflowStatisticsView.as_view()),
    ("workflows/health", workflows.WorkflowHealthView.as_view()),
    ("workflows/runs", workflows.WorkflowAllRunsView.as_view()),
    ("workflows/runs/<str:run_id>/pause", workflows.WorkflowRunPauseView.as_view()),
    ("workflows/runs/<str:run_id>/resume", workflows.WorkflowRunResumeView.as_view()),
    ("workflows/runs/<str:run_id>/cancel", workflows.WorkflowRunCancelView.as_view()),
    ("workflows/runs/<str:run_id>", workflows.WorkflowRunDetailView.as_view()),
    ("workflows/tasks/<str:task_id>", workflows.WorkflowTaskStatusView.as_view()),
    ("workflows/<str:workflow_id>/execute-async", workflows.WorkflowExecuteAsyncView.as_view()),
    ("workflows/<str:workflow_id>/execute", workflows.WorkflowExecuteView.as_view()),
    ("workflows/<str:workflow_id>/runs", workflows.WorkflowRunsForWorkflowView.as_view()),
    ("workflows/<str:workflow_id>", workflows.WorkflowDetailView.as_view()),
    # ----------------------------------------------------------- approvals
    ("approvals", approvals.ApprovalListView.as_view()),
    ("approvals/queue", approvals.ApprovalQueueView.as_view()),
    ("approvals/<str:approval_id>/approve", approvals.ApprovalApproveView.as_view()),
    ("approvals/<str:approval_id>/reject", approvals.ApprovalRejectView.as_view()),
    ("approvals/<str:approval_id>/escalate", approvals.ApprovalEscalateView.as_view()),
    ("approvals/<str:approval_id>", approvals.ApprovalDetailView.as_view()),
    # --------------------------------------------------------------- llm
    ("llm/health", llm.LlmHealthView.as_view()),
    ("llm/agent-engines", llm.AgentEnginesView.as_view()),
    ("llm/workflow-engines", llm.WorkflowEnginesView.as_view()),
    ("llm/engines", llm.CrewEnginesView.as_view()),
    ("llm/integrations", llm.IntegrationsView.as_view()),
    ("llm/models", llm.ModelsView.as_view()),
    # -------------------------------------------------------- monitoring
    ("monitoring/snapshot", monitoring.SnapshotView.as_view()),
    ("monitoring/events", monitoring.MonitoringEventsView.as_view()),
    ("monitoring/metrics", monitoring.prometheus_metrics),
    # ----------------------------------------------------------- runtime
    ("runtime/dashboard", runtime.RuntimeDashboardView.as_view()),
    ("runtime/metrics", runtime.RuntimeMetricsView.as_view()),
    ("runtime/health", runtime.RuntimeHealthView.as_view()),
    ("runtime/statistics", runtime.RuntimeStatisticsView.as_view()),
    ("runtime/executions", runtime.ExecutionListView.as_view()),
    ("runtime/executions/<str:execution_id>/timeline", runtime.ExecutionTimelineView.as_view()),
    ("runtime/executions/<str:execution_id>/logs", runtime.ExecutionLogsView.as_view()),
    ("runtime/executions/<str:execution_id>/trace", runtime.ExecutionTraceView.as_view()),
    ("runtime/executions/<str:execution_id>/events", runtime.ExecutionEventsView.as_view()),
    ("runtime/executions/<str:execution_id>/cancel", runtime.ExecutionCancelView.as_view()),
    ("runtime/executions/<str:execution_id>/retry", runtime.ExecutionRetryView.as_view()),
    ("runtime/executions/<str:execution_id>", runtime.ExecutionDetailView.as_view()),
    ("runtime/events/stream", runtime.event_stream),
    ("runtime/events", runtime.RuntimeEventsView.as_view()),
    ("runtime/alerts", runtime.RuntimeAlertsView.as_view()),
    ("runtime/alerts/evaluate", runtime.RuntimeAlertEvaluateView.as_view()),
    ("runtime/alerts/<str:alert_id>/acknowledge", runtime.RuntimeAlertAcknowledgeView.as_view()),
    # ---------------------------------------------------------- knowledge
    ("memory", kb.MemoryListView.as_view()),
    ("memory/health", kb.MemoryHealthView.as_view()),
    ("memory/search", kb.MemorySearchView.as_view()),
    ("memory/reembed", kb.MemoryReembedView.as_view()),
    ("memory/<str:memory_id>", kb.MemoryDetailView.as_view()),
    ("graph/health", kb.GraphHealthView.as_view()),
    ("graph/stats", kb.GraphStatsView.as_view()),
    ("graph/subgraph", kb.GraphSubgraphView.as_view()),
    ("graph/search", kb.GraphSearchView.as_view()),
    ("graph/query", kb.GraphQueryView.as_view()),
    ("graph/entity", kb.GraphEntityView.as_view()),
    ("graph/relate", kb.GraphRelateView.as_view()),
    # `path:` because a node id can contain slashes.
    ("graph/node/<path:node_id>/neighbours", kb.GraphNeighboursView.as_view()),
    ("knowledge", kb.KnowledgeListView.as_view()),
    ("knowledge/dashboard", kb.KnowledgeDashboardView.as_view()),
    ("knowledge/statistics", kb.KnowledgeStatisticsView.as_view()),
    ("knowledge/health", kb.KnowledgeHealthView.as_view()),
    ("knowledge/<str:knowledge_base_id>/documents", kb.KnowledgeDocumentsView.as_view()),
    ("knowledge/<str:knowledge_base_id>", kb.KnowledgeDetailView.as_view()),
    ("documents/<str:document_id>/chunks", kb.DocumentChunksView.as_view()),
    ("documents/<str:document_id>/reindex", kb.DocumentReindexView.as_view()),
    ("documents/<str:document_id>", kb.DocumentDetailView.as_view()),
    ("chatflows", kb.ChatflowListView.as_view()),
    ("chatflows/<str:chatflow_id>/execute", kb.ChatflowExecuteView.as_view()),
    ("chatflows/<str:chatflow_id>", kb.ChatflowDetailView.as_view()),
    ("evaluation", kb.EvaluationListView.as_view()),
    ("evaluation/run", kb.EvaluationRunView.as_view()),
    ("evaluation/<str:evaluation_id>", kb.EvaluationDetailView.as_view()),
    # ----------------------------------------------------------- platform
    ("marketplace", platform.MarketplaceListView.as_view()),
    ("marketplace/publish", platform.MarketplacePublishView.as_view()),
    ("marketplace/<str:listing_id>/install", platform.MarketplaceInstallView.as_view()),
    # Legacy aggregate, superseded by admin/dashboard but still served.
    ("admin/overview", platform.AdminOverviewView.as_view()),
    # ------------------------------------- Administration & Security (S6)
    # Literal segments first: `admin/users/bulk` must not be captured by
    # `admin/users/<str:user_id>`, and the same holds for every group below.
    ("admin/dashboard", admin_v2.AdminDashboardView.as_view()),
    ("admin/statistics", admin_v2.AdminStatisticsView.as_view()),
    ("admin/health", admin_v2.AdminHealthView.as_view()),
    ("admin/security/dashboard", admin_v2.SecurityDashboardView.as_view()),
    ("admin/security/events", admin_v2.AdminSecurityEventsView.as_view()),
    ("admin/security/evaluate", admin_v2.AdminSecurityEvaluateView.as_view()),
    (
        "admin/security/events/<str:event_id>/acknowledge",
        admin_v2.AdminSecurityEventAcknowledgeView.as_view(),
    ),
    ("admin/users/bulk", admin_v2.AdminUserBulkView.as_view()),
    ("admin/users", admin_v2.AdminUserListView.as_view()),
    ("admin/users/<str:user_id>/roles", admin_v2.AdminUserRolesView.as_view()),
    ("admin/users/<str:user_id>/status", admin_v2.AdminUserStatusView.as_view()),
    (
        "admin/users/<str:user_id>/reset-password",
        admin_v2.AdminUserPasswordResetView.as_view(),
    ),
    ("admin/users/<str:user_id>", admin_v2.AdminUserDetailView.as_view()),
    ("admin/organizations", admin_v2.AdminOrganizationsView.as_view()),
    ("admin/tenants", admin_v2.AdminTenantsView.as_view()),
    ("admin/permissions", admin_v2.AdminPermissionsView.as_view()),
    ("admin/roles", admin_v2.AdminRolesView.as_view()),
    ("admin/roles/<str:role_id>/permissions", admin_v2.AdminRolePermissionsView.as_view()),
    ("admin/roles/<str:role_id>", admin_v2.AdminRoleDetailView.as_view()),
    ("admin/api-keys", admin_v2.AdminApiKeyListView.as_view()),
    ("admin/api-keys/<str:api_key_id>/rotate", admin_v2.AdminApiKeyRotateView.as_view()),
    ("admin/api-keys/<str:api_key_id>/revoke", admin_v2.AdminApiKeyRevokeView.as_view()),
    ("admin/api-keys/<str:api_key_id>/expiry", admin_v2.AdminApiKeyExpiryView.as_view()),
    ("admin/sessions", admin_v2.AdminSessionsView.as_view()),
    (
        "admin/sessions/<str:session_id>/terminate",
        admin_v2.AdminSessionTerminateView.as_view(),
    ),
    ("admin/login-history", admin_v2.AdminLoginHistoryView.as_view()),
    ("admin/audit/export", admin_v2.AdminAuditExportView.as_view()),
    ("admin/audit", admin_v2.AdminAuditView.as_view()),
    ("admin/settings", admin_v2.AdminSettingsView.as_view()),
    ("admin/settings/<str:key>", admin_v2.AdminSettingDetailView.as_view()),
    ("admin/license", admin_v2.AdminLicenseView.as_view()),
    ("settings/profile", platform.SettingsProfileView.as_view()),
    ("settings/password", platform.SettingsPasswordView.as_view()),
    ("mcp/servers", platform.McpServerListView.as_view()),
    ("mcp/servers/<str:server_id>/discover", platform.McpDiscoverView.as_view()),
    ("mcp/servers/<str:server_id>/health", platform.McpHealthView.as_view()),
    ("mcp/servers/<str:server_id>/call", platform.McpCallView.as_view()),
    ("mcp/servers/<str:server_id>", platform.McpServerDetailView.as_view()),
    # ------------------------------------- MCP & Integration Hub (Sprint 7)
    # Same ordering rule as everywhere above: every literal segment is
    # registered before the `<str:…>` capture that would otherwise swallow it.
    ("integrations/dashboard", integrations.IntegrationDashboardView.as_view()),
    ("integrations/health", integrations.IntegrationHealthView.as_view()),
    ("integrations/health/evaluate", integrations.IntegrationHealthEvaluateView.as_view()),
    ("integrations/quota", integrations.IntegrationQuotaView.as_view()),
    # MCP servers
    ("integrations/mcp/servers", integrations.MCPServerListView.as_view()),
    ("integrations/mcp/servers/<str:server_id>/start", integrations.MCPServerStartView.as_view()),
    ("integrations/mcp/servers/<str:server_id>/stop", integrations.MCPServerStopView.as_view()),
    (
        "integrations/mcp/servers/<str:server_id>/restart",
        integrations.MCPServerRestartView.as_view(),
    ),
    (
        "integrations/mcp/servers/<str:server_id>/capabilities",
        integrations.MCPServerCapabilitiesView.as_view(),
    ),
    ("integrations/mcp/servers/<str:server_id>/health", integrations.MCPServerHealthView.as_view()),
    ("integrations/mcp/servers/<str:server_id>", integrations.MCPServerDetailView.as_view()),
    # Connectors
    ("integrations/connectors", integrations.ConnectorListView.as_view()),
    (
        "integrations/connectors/<str:connector_id>/install",
        integrations.ConnectorInstallView.as_view(),
    ),
    ("integrations/connectors/<str:connector_id>/sync", integrations.ConnectorSyncView.as_view()),
    ("integrations/connectors/<str:connector_id>/test", integrations.ConnectorTestView.as_view()),
    (
        "integrations/connectors/<str:connector_id>/enable",
        integrations.ConnectorEnableView.as_view(),
    ),
    ("integrations/connectors/<str:connector_id>", integrations.ConnectorDetailView.as_view()),
    # Marketplace
    ("integrations/marketplace", integrations.MarketplaceView.as_view()),
    ("integrations/marketplace/installed", integrations.MarketplaceInstalledView.as_view()),
    (
        "integrations/marketplace/<str:asset_id>/install",
        integrations.MarketplaceInstallView.as_view(),
    ),
    ("integrations/marketplace/<str:asset_id>/update", integrations.MarketplaceUpdateView.as_view()),
    ("integrations/marketplace/<str:asset_id>/rate", integrations.MarketplaceRateView.as_view()),
    ("integrations/marketplace/<str:asset_id>", integrations.MarketplaceAssetDetailView.as_view()),
    # OAuth — `callback` and `providers`/`connections` before the id captures.
    ("integrations/oauth/callback", integrations.OAuthCallbackView.as_view()),
    ("integrations/oauth/providers", integrations.OAuthProvidersView.as_view()),
    ("integrations/oauth/connections", integrations.OAuthConnectionsView.as_view()),
    ("integrations/oauth/<str:provider_id>/connect", integrations.OAuthConnectView.as_view()),
    (
        "integrations/oauth/<str:connection_id>/disconnect",
        integrations.OAuthDisconnectView.as_view(),
    ),
    ("integrations/oauth/<str:connection_id>/refresh", integrations.OAuthRefreshView.as_view()),
    # Webhooks — the public receiver is registered before the id capture so a
    # slug can never be mistaken for a webhook id.
    ("integrations/webhooks", integrations.WebhookListView.as_view()),
    ("integrations/webhooks/deliveries", integrations.WebhookDeliveriesView.as_view()),
    ("integrations/webhooks/incoming/<str:slug>", integrations.WebhookIncomingView.as_view()),
    ("integrations/webhooks/<str:webhook_id>/test", integrations.WebhookTestView.as_view()),
    ("integrations/webhooks/<str:webhook_id>/secret", integrations.WebhookSecretView.as_view()),
    (
        "integrations/webhooks/<str:webhook_id>/deliveries",
        integrations.WebhookDeliveriesView.as_view(),
    ),
    ("integrations/webhooks/<str:webhook_id>", integrations.WebhookDetailView.as_view()),
    # Synchronisation
    ("integrations/sync/jobs", integrations.SyncJobListView.as_view()),
    ("integrations/sync/run-due", integrations.SyncRunDueView.as_view()),
    ("integrations/sync/jobs/<str:job_id>", integrations.SyncJobDetailView.as_view()),
    # API gateway
    ("integrations/endpoints", integrations.APIEndpointListView.as_view()),
    ("integrations/endpoints/<str:endpoint_id>/call", integrations.APIEndpointCallView.as_view()),
    ("integrations/endpoints/<str:endpoint_id>", integrations.APIEndpointDetailView.as_view()),
    # --------------------------------- LLMOps & AI Model Lifecycle (Sprint 8)
    ("llmops/dashboard", llmops.LLMOpsDashboardView.as_view()),
    ("llmops/models", llmops.ModelListView.as_view()),
    ("llmops/models/<str:model_id>", llmops.ModelDetailView.as_view()),
    ("llmops/deployments", llmops.DeploymentListView.as_view()),
    ("llmops/deployments/<str:deployment_id>/stop", llmops.DeploymentStopView.as_view()),
    ("llmops/deployments/<str:deployment_id>/restart", llmops.DeploymentRestartView.as_view()),
    ("llmops/deployments/<str:deployment_id>", llmops.DeploymentDetailView.as_view()),
    ("llmops/experiments", llmops.ExperimentListView.as_view()),
    ("llmops/experiments/<str:experiment_id>/stop", llmops.ExperimentStopView.as_view()),
    ("llmops/datasets", llmops.DatasetListView.as_view()),
    ("llmops/datasets/<str:dataset_id>", llmops.DatasetDetailView.as_view()),
    ("llmops/prompts", llmops.PromptTemplateListView.as_view()),
    ("llmops/prompts/<str:template_id>/versions", llmops.PromptVersionListView.as_view()),
    ("llmops/evaluations", llmops.EvaluationListView.as_view()),
    ("llmops/benchmarks", llmops.BenchmarkListView.as_view()),
    ("llmops/gpus", llmops.GPUResourceListView.as_view()),

    ("governance/dashboard", governance.GovernanceDashboardView.as_view()),
    ("governance/policies", governance.PolicyListView.as_view()),
    ("governance/policies/<str:policy_id>", governance.PolicyDetailView.as_view()),
    ("governance/risks", governance.RiskListView.as_view()),
    ("governance/risks/<str:risk_id>", governance.RiskDetailView.as_view()),
    ("governance/compliance", governance.ComplianceView.as_view()),
    ("governance/approvals/<str:approval_id>/approve", governance.ApprovalApproveView.as_view()),
    ("governance/approvals/<str:approval_id>/reject", governance.ApprovalRejectView.as_view()),
    ("governance/approvals", governance.ApprovalListView.as_view()),
    ("governance/evidence", governance.AuditEvidenceListView.as_view()),
    ("governance/assets", governance.AssetListView.as_view()),
    ("governance/model-cards", governance.ModelCardListView.as_view()),
    ("governance/reports/<str:report_id>", governance.GovernanceReportDetailView.as_view()),
    ("governance/reports", governance.GovernanceReportListView.as_view()),

    ("finops/dashboard", finops.FinOpsDashboardView.as_view()),
    ("finops/summary", finops.CostSummaryView.as_view()),
    ("finops/token-usage", finops.TokenUsageView.as_view()),
    ("finops/model-costs", finops.ModelCostView.as_view()),
    ("finops/agent-costs", finops.AgentCostView.as_view()),
    ("finops/infrastructure", finops.InfrastructureCostView.as_view()),
    ("finops/budgets/<str:budget_id>", finops.BudgetDetailView.as_view()),
    ("finops/budgets", finops.BudgetListView.as_view()),
    ("finops/chargebacks", finops.ChargebackListView.as_view()),
    ("finops/recommendations", finops.OptimizationListView.as_view()),
    ("finops/forecasts", finops.CapacityForecastView.as_view()),
    ("finops/reports/<str:report_id>", finops.FinOpsReportDetailView.as_view()),
    ("finops/reports", finops.FinOpsReportListView.as_view()),

    ("platform-engineering/dashboard", platform_engineering.PlatformEngineeringDashboardView.as_view()),
    ("platform-engineering/pipelines/<str:pipeline_id>/run", platform_engineering.PipelineRunView.as_view()),
    ("platform-engineering/pipelines/<str:pipeline_id>/cancel", platform_engineering.PipelineCancelView.as_view()),
    ("platform-engineering/pipelines/<str:pipeline_id>", platform_engineering.PipelineDetailView.as_view()),
    ("platform-engineering/pipelines", platform_engineering.PipelineListView.as_view()),
    ("platform-engineering/repositories/<str:repository_id>/sync", platform_engineering.GitRepositorySyncView.as_view()),
    ("platform-engineering/repositories", platform_engineering.GitRepositoryListView.as_view()),
    ("platform-engineering/deployments/<str:deployment_id>/deploy", platform_engineering.DeploymentDeployView.as_view()),
    ("platform-engineering/deployments/<str:deployment_id>/rollback", platform_engineering.DeploymentRollbackView.as_view()),
    ("platform-engineering/deployments", platform_engineering.DeploymentListView.as_view()),
    ("platform-engineering/clusters/<str:cluster_id>/refresh", platform_engineering.KubernetesClusterRefreshView.as_view()),
    ("platform-engineering/clusters", platform_engineering.KubernetesClusterListView.as_view()),
    ("platform-engineering/reports/<str:report_id>", platform_engineering.PlatformEngineeringReportDetailView.as_view()),
    ("platform-engineering/reports", platform_engineering.PlatformEngineeringReportListView.as_view()),
    ("research/dashboard", research.ResearchDashboardView.as_view()),
    ("research/experiments/<str:experiment_id>/run", research.ExperimentRunView.as_view()),
    ("research/experiments/<str:experiment_id>/archive", research.ExperimentArchiveView.as_view()),
    ("research/experiments/<str:experiment_id>", research.ExperimentDetailView.as_view()),
    ("research/experiments", research.ExperimentListView.as_view()),
    ("research/runs", research.ExperimentRunListView.as_view()),
    ("research/hyperparameter-trials", research.HyperparameterTrialListView.as_view()),
    ("research/prompt-variants", research.PromptVariantListView.as_view()),
    ("research/dataset-versions", research.DatasetVersionListView.as_view()),
    ("research/ab-tests/<str:test_id>/run", research.ABTestRunView.as_view()),
    ("research/ab-tests", research.ABTestListView.as_view()),
    ("research/reports/<str:report_id>", research.ExperimentReportDetailView.as_view()),
    ("research/reports", research.ExperimentReportListView.as_view()),
    # --------------------------------- Prompt Engineering Studio (Sprint 9)
    ("prompt-studio/dashboard", promptstudio.PromptStudioDashboardView.as_view()),
    # `prompts/import` is a literal segment shaped exactly like
    # `prompts/<prompt_id>` — it must be registered first or "import" would
    # be captured as a prompt id.
    ("prompt-studio/prompts/import", promptstudio.PromptImportView.as_view()),
    ("prompt-studio/prompts", promptstudio.PromptListView.as_view()),
    ("prompt-studio/prompts/<str:prompt_id>/duplicate", promptstudio.PromptDuplicateView.as_view()),
    ("prompt-studio/prompts/<str:prompt_id>/archive", promptstudio.PromptArchiveView.as_view()),
    ("prompt-studio/prompts/<str:prompt_id>/export", promptstudio.PromptExportView.as_view()),
    ("prompt-studio/prompts/<str:prompt_id>/optimize", promptstudio.PromptOptimizeView.as_view()),
    ("prompt-studio/prompts/<str:prompt_id>", promptstudio.PromptDetailView.as_view()),
    ("prompt-studio/executions", promptstudio.PromptExecutionListView.as_view()),
    ("prompt-studio/chains", promptstudio.PromptChainListView.as_view()),
    ("prompt-studio/chains/<str:chain_id>/steps/reorder", promptstudio.PromptChainStepReorderView.as_view()),
    ("prompt-studio/chains/<str:chain_id>/steps/<str:step_id>", promptstudio.PromptChainStepDetailView.as_view()),
    ("prompt-studio/chains/<str:chain_id>/steps", promptstudio.PromptChainStepListView.as_view()),
    ("prompt-studio/chains/<str:chain_id>/execute", promptstudio.PromptChainExecuteView.as_view()),
    ("prompt-studio/chains/<str:chain_id>/runs", promptstudio.PromptChainRunListView.as_view()),
    ("prompt-studio/chains/<str:chain_id>", promptstudio.PromptChainDetailView.as_view()),
    ("prompt-studio/tests", promptstudio.PromptTestListView.as_view()),
    ("prompt-studio/analytics", promptstudio.PromptAnalyticsView.as_view()),
    ("prompt-studio/collections", promptstudio.PromptCollectionListView.as_view()),
    ("prompt-studio/collections/<str:collection_id>", promptstudio.PromptCollectionDetailView.as_view()),
    # ------------------------- AI Observability & Reliability Center (Sprint 10)
    ("observability/dashboard", observability.ObservabilityDashboardView.as_view()),
    ("observability/search", observability.ObservabilitySearchView.as_view()),
    ("observability/traces", observability.TraceListView.as_view()),
    ("observability/traces/<str:trace_id>/spans", observability.TraceSpansView.as_view()),
    ("observability/traces/<str:trace_id>/timeline", observability.TraceTimelineView.as_view()),
    ("observability/traces/<str:trace_id>/export", observability.TraceExportView.as_view()),
    ("observability/traces/<str:trace_id>", observability.TraceDetailView.as_view()),
    ("observability/sessions", observability.ReplaySessionListView.as_view()),
    (
        "observability/sessions/<str:session_id>/replay",
        observability.ReplaySessionReplayView.as_view(),
    ),
    ("observability/costs", observability.CostMetricListView.as_view()),
    ("observability/tokens", observability.TokenMetricListView.as_view()),
    ("observability/safety", observability.SafetyEventListView.as_view()),
    ("observability/guardrails", observability.GuardrailViolationListView.as_view()),
    ("observability/alerts", observability.ObservabilityAlertListView.as_view()),
    (
        "observability/alerts/<str:alert_id>/acknowledge",
        observability.ObservabilityAlertAcknowledgeView.as_view(),
    ),
    ("observability/audit", observability.ObservabilityAuditView.as_view()),
    # --------------------------- AI Evaluation & Benchmarking Center (Sprint 11)
    # A distinct `eval-center` prefix — `evaluation/*` is already owned by
    # Sprint 4/5's knowledge-retrieval evaluation (see `app/models/eval_center.py`).
    ("eval-center/dashboard", eval_center.EvalDashboardView.as_view()),
    ("eval-center/search", eval_center.EvalSearchView.as_view()),
    ("eval-center/datasets", eval_center.EvalDatasetListView.as_view()),
    ("eval-center/datasets/<str:dataset_id>", eval_center.EvalDatasetDetailView.as_view()),
    ("eval-center/runs", eval_center.EvalRunListView.as_view()),
    ("eval-center/runs/<str:run_id>/cancel", eval_center.EvalRunCancelView.as_view()),
    ("eval-center/runs/<str:run_id>/scorecard", eval_center.EvalRunScorecardView.as_view()),
    ("eval-center/runs/<str:run_id>", eval_center.EvalRunDetailView.as_view()),
    ("eval-center/benchmarks", eval_center.EvalBenchmarkListView.as_view()),
    (
        "eval-center/benchmarks/<str:benchmark_id>/results",
        eval_center.EvalBenchmarkResultsView.as_view(),
    ),
    ("eval-center/experiments", eval_center.EvalExperimentListView.as_view()),
    ("eval-center/scorecards", eval_center.EvalScorecardListView.as_view()),
    ("eval-center/leaderboard", eval_center.EvalLeaderboardView.as_view()),
    ("eval-center/reports", eval_center.EvalReportListView.as_view()),
    ("eval-center/reports/<str:report_id>/export", eval_center.EvalReportExportView.as_view()),
    ("eval-center/reports/<str:report_id>", eval_center.EvalReportDetailView.as_view()),
    # --------------------------- AI Security Operations (AISecOps) (Sprint 14)
    ("security/dashboard", security.SecurityDashboardView.as_view()),
    ("security/prompt/findings", security.PromptFindingsView.as_view()),
    ("security/prompt/pii", security.PiiFindingsView.as_view()),
    ("security/model-api", security.ModelApiSecurityView.as_view()),
    ("security/prompt/scan", security.PromptScanView.as_view()),
    ("security/prompt/violations/<str:violation_id>/resolve", security.GuardrailViolationResolveView.as_view()),
    ("security/prompt/violations", security.GuardrailViolationsView.as_view()),
    ("security/runtime/alerts/<str:alert_id>/acknowledge", security.RuntimeAlertAcknowledgeView.as_view()),
    ("security/runtime/alerts", security.RuntimeAlertsView.as_view()),
    ("security/integrations", security.IntegrationSecurityView.as_view()),
    ("security/policies/<str:policy_id>", security.SecurityPolicyDetailView.as_view()),
    ("security/policies", security.SecurityPolicyListView.as_view()),
    ("security/incidents/<str:incident_id>", security.SecurityIncidentDetailView.as_view()),
    ("security/incidents", security.SecurityIncidentListView.as_view()),
    ("security/reports/<str:report_id>/export", security.SecurityReportExportView.as_view()),
    ("security/reports/<str:report_id>", security.SecurityReportDetailView.as_view()),
    ("security/reports", security.SecurityReportListView.as_view()),
    # ------------------------- AI DataOps & Enterprise Data Platform (Sprint 15)
    ("dataops/dashboard", dataops.DataOpsDashboardView.as_view()),
    ("dataops/search", dataops.DataOpsSearchView.as_view()),
    ("dataops/assets/<str:asset_id>", dataops.DataAssetDetailView.as_view()),
    ("dataops/assets", dataops.DataAssetListView.as_view()),
    ("dataops/pipelines/<str:pipeline_id>/run", dataops.PipelineRunView.as_view()),
    ("dataops/pipelines/<str:pipeline_id>", dataops.PipelineDetailView.as_view()),
    ("dataops/pipelines", dataops.PipelineListView.as_view()),
    ("dataops/quality", dataops.QualityMetricsView.as_view()),
    ("dataops/lineage", dataops.LineageView.as_view()),
    ("dataops/semantic/<str:object_id>", dataops.SemanticObjectDetailView.as_view()),
    ("dataops/semantic", dataops.SemanticObjectListView.as_view()),
    ("dataops/vectorization/<str:job_id>/run", dataops.VectorizationRunView.as_view()),
    ("dataops/vectorization", dataops.VectorizationListView.as_view()),
    ("dataops/reports/<str:report_id>/export", dataops.DataOpsReportExportView.as_view()),
    ("dataops/reports/<str:report_id>", dataops.DataOpsReportDetailView.as_view()),
    ("dataops/reports", dataops.DataOpsReportListView.as_view()),
    # --------------------- Embedded Dify AI Application Studio (Sprint 20)
    # `dify` (via `connector_service.py`'s catalogue) and the single
    # env-configured `dify_client` (Workflow Studio's "dify" node,
    # `llm/integrations`) predate this block and are untouched — nothing
    # below reuses either path.
    ("dify/dashboard", dify.DifyDashboardView.as_view()),
    ("dify/search", dify.DifySearchView.as_view()),
    ("dify/models", dify.DifyModelListView.as_view()),
    ("dify/workflows", dify.DifyWorkflowListView.as_view()),
    ("dify/apps/<str:app_id>/publish", dify.DifyAppPublishView.as_view()),
    ("dify/apps/<str:app_id>/disable", dify.DifyAppDisableView.as_view()),
    ("dify/apps/<str:app_id>/invoke", dify.DifyAppInvokeView.as_view()),
    ("dify/apps/<str:app_id>/governance/submit", dify.DifyAppGovernanceSubmitView.as_view()),
    ("dify/apps/<str:app_id>/governance", dify.DifyAppGovernanceView.as_view()),
    ("dify/apps/<str:app_id>", dify.DifyAppDetailView.as_view()),
    ("dify/apps", dify.DifyAppListView.as_view()),
    ("dify/executions/<str:execution_id>/stop", dify.DifyExecutionStopView.as_view()),
    ("dify/executions/<str:execution_id>", dify.DifyExecutionDetailView.as_view()),
    ("dify/executions", dify.DifyExecutionListView.as_view()),
    (
        "dify/knowledge/<str:knowledge_id>/documents/<str:document_id>",
        dify.DifyKnowledgeDocumentDetailView.as_view(),
    ),
    ("dify/knowledge/<str:knowledge_id>/documents", dify.DifyKnowledgeDocumentListView.as_view()),
    ("dify/knowledge/<str:knowledge_id>/retrieval", dify.DifyKnowledgeRetrievalView.as_view()),
    ("dify/knowledge/<str:knowledge_id>", dify.DifyKnowledgeDetailView.as_view()),
    ("dify/knowledge", dify.DifyKnowledgeListView.as_view()),
    # `audit` is a literal segment shaped exactly like `governance/<app_id>`
    # — it must be registered before that capture or it would be read as an
    # application id.
    ("dify/governance/audit", dify.DifyGovernanceAuditView.as_view()),
    ("dify/governance/<str:app_id>/test", dify.DifyGovernanceTestConnectionView.as_view()),
    ("dify/governance/<str:app_id>/rotate-key", dify.DifyGovernanceRotateKeyView.as_view()),
    ("dify/governance/<str:app_id>", dify.DifyGovernanceConfigView.as_view()),
    # ------------------ Embedded n8n Workflow Automation Studio (Sprint 21)
    # `n8n` (via `connector_service.py`'s catalogue) and the single
    # env-configured `n8n_client` (Workflow Studio's "n8n" node,
    # `llm/integrations`) predate this block and are untouched — nothing
    # below reuses either path. Unlike Dify, workflows/executions are read
    # live from n8n's own REST API rather than mirrored locally, so most of
    # this block has no `<str:...>` capture at all (there is one registered
    # connection/policy, not a per-application registry) — the exceptions
    # are `workflows/<id>`, `executions/<id>` and `credentials/<id>`.
    ("n8n/dashboard", n8n.N8nDashboardView.as_view()),
    ("n8n/health", n8n.N8nHealthView.as_view()),
    ("n8n/search", n8n.N8nSearchView.as_view()),
    ("n8n/connection/test", n8n.N8nConnectionTestView.as_view()),
    ("n8n/connection", n8n.N8nConnectionView.as_view()),
    ("n8n/workflows/<str:workflow_id>/activate", n8n.N8nWorkflowActivateView.as_view()),
    ("n8n/workflows/<str:workflow_id>/deactivate", n8n.N8nWorkflowDeactivateView.as_view()),
    ("n8n/workflows/<str:workflow_id>", n8n.N8nWorkflowDetailView.as_view()),
    ("n8n/workflows", n8n.N8nWorkflowListView.as_view()),
    ("n8n/executions/<str:execution_id>/retry", n8n.N8nExecutionRetryView.as_view()),
    ("n8n/executions/<str:execution_id>/cancel", n8n.N8nExecutionCancelView.as_view()),
    ("n8n/executions/<str:execution_id>", n8n.N8nExecutionDetailView.as_view()),
    ("n8n/executions", n8n.N8nExecutionListView.as_view()),
    ("n8n/credentials/<str:credential_id>/test", n8n.N8nCredentialTestView.as_view()),
    ("n8n/credentials/<str:credential_id>/rotate", n8n.N8nCredentialRotateView.as_view()),
    ("n8n/credentials/<str:credential_id>", n8n.N8nCredentialDetailView.as_view()),
    ("n8n/credentials", n8n.N8nCredentialListView.as_view()),
    ("n8n/projects", n8n.N8nProjectListView.as_view()),
    ("n8n/users", n8n.N8nUserListView.as_view()),
    # Sales & Marketing template library. `facets` is a literal and must stay
    # above the `<str:template_id>` capture.
    ("n8n/templates/facets", n8n.N8nTemplateFacetsView.as_view()),
    ("n8n/templates/<str:template_id>/import", n8n.N8nTemplateImportView.as_view()),
    ("n8n/templates/<str:template_id>", n8n.N8nTemplateDetailView.as_view()),
    ("n8n/templates", n8n.N8nTemplateListView.as_view()),
    ("n8n/demo/<str:slug>/run", n8n.N8nDemoRunView.as_view()),
    ("n8n/demo", n8n.N8nDemoListView.as_view()),
    ("n8n/tags", n8n.N8nTagListView.as_view()),
    ("n8n/webhooks", n8n.N8nWebhookListView.as_view()),
    # `audit` is a literal segment sitting next to the bare `governance`
    # config route — both are literals (no capture), so there is no
    # swallowing risk the way Dify's `governance/<app_id>` had.
    ("n8n/governance/audit", n8n.N8nGovernanceAuditView.as_view()),
    ("n8n/governance", n8n.N8nGovernanceView.as_view()),
    ("n8n/agentic/invoke", n8n.N8nAgenticInvokeView.as_view()),
    # --------------------- Enterprise AI Marketplace & Asset Hub (Sprint 19)
    # `/marketplace` (bare), `/marketplace/publish` and
    # `/marketplace/<id>/install` belong to the Sprint 1/7 install-a-real-
    # object marketplace (platform.py / integrations.py) and are untouched —
    # none of the paths below collide with them.
    ("marketplace/dashboard", marketplace.MarketplaceDashboardView.as_view()),
    ("marketplace/search", marketplace.MarketplaceSearchView.as_view()),
    ("marketplace/collections", marketplace.CollectionListView.as_view()),
    ("marketplace/reports/<str:report_id>/export", marketplace.MarketplaceReportExportView.as_view()),
    ("marketplace/reports/<str:report_id>", marketplace.MarketplaceReportDetailView.as_view()),
    ("marketplace/reports", marketplace.MarketplaceReportListView.as_view()),
    ("marketplace/assets/<str:asset_id>/install", marketplace.AssetInstallView.as_view()),
    ("marketplace/assets/<str:asset_id>/certify", marketplace.AssetCertifyView.as_view()),
    ("marketplace/assets/<str:asset_id>/versions", marketplace.AssetVersionListView.as_view()),
    ("marketplace/assets/<str:asset_id>/certifications", marketplace.AssetCertificationListView.as_view()),
    ("marketplace/assets/<str:asset_id>/ratings", marketplace.AssetRatingListView.as_view()),
    ("marketplace/assets/<str:asset_id>", marketplace.AssetDetailView.as_view()),
    ("marketplace/assets", marketplace.AssetListView.as_view()),
    # ------------------------------- CrewAI multi-agent pillar (Sprint 22)
    # A distinct `crewai/*` prefix from the pre-existing `crew/*` routes
    # above — different first path segment, so there is no collision despite
    # the substring overlap. Crew/agent/tool CRUD itself is not duplicated
    # here; it stays at `crew/*`, `agents/*` and `tools/*` and this pillar's
    # frontend calls those directly. These routes only add what didn't exist
    # yet: task templates, and analytical views over `AgentRun`/`EventRecord`.
    ("crewai/dashboard", crewai.CrewAiDashboardView.as_view()),
    ("crewai/engine/status", crewai.CrewAiEngineStatusView.as_view()),
    ("crewai/insights", crewai.CrewAiInsightsView.as_view()),
    ("crewai/executions", crewai.CrewAiExecutionListView.as_view()),
    ("crewai/logs", crewai.CrewAiLogsView.as_view()),
    ("crewai/tasks/<str:task_id>", crewai.CrewAiTaskDetailView.as_view()),
    ("crewai/crews/<str:crew_id>/tasks", crewai.CrewAiTaskListView.as_view()),
    # --------------------------------- DSPy programmatic LM pillar (Sprint 23)
    # A fourth engine pillar, same shape as CrewAI: DSPy is a Python framework
    # with no self-hostable web product to link to, so it runs the real
    # library in an isolated `.venv-dspy` sidecar subprocess (see
    # `dspy_engine.py`/`dspy_runner/runner.py`). Unlike CrewAI, "a program
    # with a typed signature" is a genuinely new domain here, so this pillar
    # owns full CRUD for its own objects rather than reusing another route.
    ("dspy/dashboard", dspy.DspyDashboardView.as_view()),
    ("dspy/engine/status", dspy.DspyEngineStatusView.as_view()),
    ("dspy/insights", dspy.DspyInsightsView.as_view()),
    ("dspy/logs", dspy.DspyLogsView.as_view()),
    ("dspy/executions", dspy.DspyExecutionListView.as_view()),
    ("dspy/datasets/<str:dataset_id>", dspy.DspyDatasetDetailView.as_view()),
    ("dspy/datasets", dspy.DspyDatasetListView.as_view()),
    ("dspy/programs/<str:program_id>/execute", dspy.DspyProgramExecuteView.as_view()),
    ("dspy/programs/<str:program_id>/executions", dspy.DspyProgramExecutionsView.as_view()),
    ("dspy/programs/<str:program_id>/evaluate", dspy.DspyProgramEvaluateView.as_view()),
    ("dspy/programs/<str:program_id>/evaluations", dspy.DspyProgramEvaluationsView.as_view()),
    ("dspy/programs/<str:program_id>/optimize", dspy.DspyProgramOptimizeView.as_view()),
    ("dspy/programs/<str:program_id>/optimizations", dspy.DspyProgramOptimizationsView.as_view()),
    ("dspy/programs/<str:program_id>", dspy.DspyProgramDetailView.as_view()),
    ("dspy/programs", dspy.DspyProgramListView.as_view()),
]

# `django-admin/`, not `admin/`: the API already owns `/api/v1/admin/*`, and
# keeping the Django admin off that prefix avoids any chance of a collision.
urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/v1/ontology/", include("prime_ontology.urls")),
]

for route, view in API_ROUTES:
    urlpatterns.append(path(f"api/v1/{route}", view))
    urlpatterns.append(path(f"api/v1/{route}/", view))
