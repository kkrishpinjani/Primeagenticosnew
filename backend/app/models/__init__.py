"""Model package — importing this registers every table on Base.metadata."""

from app.models.admin import (
    License,
    LoginHistory,
    Permission,
    PlatformSetting,
    SecurityEvent,
    Tenant,
    UserSession,
    role_permissions,
    user_roles,
)
from app.models.agent import Agent, AgentRun, Crew, CrewMember, Tool, agent_tools
from app.models.integration import (
    APIEndpoint,
    AssetInstallation,
    AssetRating,
    Connector,
    IntegrationHealth,
    OAuthConnection,
    OAuthFlow,
    SyncJob,
    Webhook,
    WebhookDelivery,
)
from app.models.knowledge import (
    Chatflow,
    DocumentChunk,
    KnowledgeBase,
    KnowledgeDocument,
    RetrievalEvaluation,
)
from app.models.memory import MemoryEntry
from app.models.runtime import RuntimeAlert, RuntimeLog, TraceSpan
from app.models.platform import ApiKey, AuditLog, MarketplaceListing, MCPServer
from app.models.user import Organization, Role, User
from app.models.workflow import Approval, EventRecord, Workflow, WorkflowRun

__all__ = [
    "APIEndpoint",
    "AssetInstallation",
    "AssetRating",
    "Connector",
    "IntegrationHealth",
    "OAuthConnection",
    "OAuthFlow",
    "SyncJob",
    "Webhook",
    "WebhookDelivery",
    "License",
    "LoginHistory",
    "Permission",
    "PlatformSetting",
    "SecurityEvent",
    "Tenant",
    "UserSession",
    "role_permissions",
    "user_roles",
    "Agent",
    "AgentRun",
    "Crew",
    "CrewMember",
    "Tool",
    "Chatflow",
    "DocumentChunk",
    "KnowledgeBase",
    "KnowledgeDocument",
    "RetrievalEvaluation",
    "MemoryEntry",
    "RuntimeAlert",
    "RuntimeLog",
    "TraceSpan",
    "ApiKey",
    "AuditLog",
    "MarketplaceListing",
    "MCPServer",
    "agent_tools",
    "Organization",
    "Role",
    "User",
    "Approval",
    "EventRecord",
    "Workflow",
    "WorkflowRun",
]
