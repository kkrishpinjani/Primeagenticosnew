"""Integration Hub schemas — the Sprint 7 wire contract.

These mirror `frontend/types/integration.ts` field for field, in the same order,
so the two can be read side by side. Three mappings are not one-to-one with the
database and are worth naming:

* **`authenticated` replaces the credential.** Connectors, MCP servers and API
  endpoints all store secrets; none of them serialise one. The boolean answers
  the only question the console needs — is this thing able to authenticate.
* **`status` on an MCP server is its *lifecycle*, not its connection verdict.**
  The pre-existing `/mcp/servers` contract keeps returning `status` from the
  `status` column; the Integration Hub reads `lifecycle`. See the model.
* **Timestamps are naive UTC**, matching every other column in the schema, and
  serialise without a trailing 'Z' exactly as Sprints 1–6 do.
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

# --------------------------------------------------------------- MCP server
MCPTransport = Literal["stdio", "http", "https", "websocket"]
MCPServerStatus = Literal["Running", "Stopped", "Starting", "Stopping", "Error"]


class MCPServerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    serverId: str
    name: str
    description: str | None = ""
    version: str = "1.0.0"
    transport: MCPTransport = "http"
    endpoint: str = ""
    status: MCPServerStatus = "Stopped"
    authenticated: bool = False
    capabilities: list[str] = Field(default_factory=list)
    toolCount: int = 0
    resourceCount: int = 0
    promptCount: int = 0
    createdAt: datetime
    updatedAt: datetime

    # Beyond the brief's minimum, and used by the manager's detail drawer.
    tools: list[dict] = Field(default_factory=list)
    resources: list[dict] = Field(default_factory=list)
    prompts: list[dict] = Field(default_factory=list)
    enabled: bool = True
    lastError: str | None = None
    lastSeenAt: datetime | None = None


class MCPServerRequest(BaseModel):
    """Register or update. Every field optional on update; the service merges."""

    name: str = Field(default="", max_length=120)
    description: str = ""
    version: str = "1.0.0"
    transport: MCPTransport = "http"
    endpoint: str = ""
    # Sent once at registration and on an explicit credential change. An empty
    # string means "leave the stored token alone", so a client that never
    # receives the secret cannot erase it by saving the form.
    authToken: str = ""
    enabled: bool = True


# ---------------------------------------------------------------- Connector
ConnectorCategory = Literal[
    "AI",
    "Cloud",
    "CRM",
    "ERP",
    "Database",
    "Storage",
    "Messaging",
    "Source Control",
    "ITSM",
    "Productivity",
    "Security",
    "Custom",
]
ConnectorStatus = Literal["Installed", "Disconnected", "Syncing", "Error", "Disabled"]


class ConnectorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    connectorId: str
    name: str
    category: ConnectorCategory = "Custom"
    vendor: str = ""
    version: str = "1.0.0"
    status: ConnectorStatus = "Disconnected"
    authenticated: bool = False
    supportsWebhook: bool = False
    supportsOAuth: bool = False
    lastSyncAt: datetime | None = None
    createdAt: datetime

    # Catalogue metadata the browse view renders.
    slug: str = ""
    description: str = ""
    icon: str = "extension"
    docsUrl: str = ""
    installed: bool = False
    # Which configuration fields the connector needs, so the install dialog can
    # build its form from the descriptor instead of hard-coding one per vendor.
    configFields: list["ConnectorField"] = Field(default_factory=list)
    missingConfig: list[str] = Field(default_factory=list)
    lastError: str | None = None
    lastSyncRecords: int = 0
    syncIntervalMinutes: int = 0
    capabilities: list[str] = Field(default_factory=list)


class ConnectorField(BaseModel):
    key: str
    label: str
    required: bool = True
    secret: bool = False
    placeholder: str = ""
    help: str = ""


class ConnectorInstallRequest(BaseModel):
    # Non-secret settings (base URL, workspace, project key…).
    config: dict = Field(default_factory=dict)
    # Secrets. Merged into the stored credentials; blank values are ignored so
    # an unchanged password field cannot wipe the saved one.
    credentials: dict = Field(default_factory=dict)
    # Authenticate through an existing OAuth connection instead of a secret.
    oauthConnectionId: str | None = None
    syncIntervalMinutes: int = 0


# -------------------------------------------------------------- Marketplace
MarketplaceAssetType = Literal[
    "Agent", "Workflow", "Tool", "Prompt", "Knowledge Pack", "Template", "Evaluation"
]


class MarketplaceAssetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    assetId: str
    name: str
    type: MarketplaceAssetType = "Agent"
    publisher: str = ""
    description: str = ""
    version: str = "1.0.0"
    rating: float = 0.0
    downloads: int = 0
    installed: bool = False
    tags: list[str] = Field(default_factory=list)

    # Extras the catalogue view uses.
    category: str = "General"
    icon: str = "build"
    verified: bool = False
    ratingsCount: int = 0
    installedVersion: str | None = None
    updateAvailable: bool = False


class InstalledAssetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    installationId: str
    assetId: str
    version: str
    installedAt: datetime
    updatedAt: datetime | None = None

    assetName: str = ""
    createdKind: str = ""
    installedBy: str = ""


class AssetRateRequest(BaseModel):
    rating: float = Field(ge=0, le=5)
    comment: str = Field(default="", max_length=1000)


# -------------------------------------------------------------------- OAuth
class OAuthProviderOut(BaseModel):
    providerId: str
    name: str
    icon: str | None = None
    authorizationUrl: str
    supportsPKCE: bool = False

    # Whether client credentials are present for this deployment. Without them
    # `connect` cannot start a real flow, and the UI says so rather than opening
    # a window that will fail at the provider.
    configured: bool = False
    configHint: str = ""
    scopes: list[str] = Field(default_factory=list)
    category: str = "Productivity"
    connected: bool = False


class OAuthConnectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    connectionId: str
    providerId: str
    accountName: str = ""
    scopes: list[str] = Field(default_factory=list)
    connected: bool = False
    expiresAt: datetime | None = None
    connectedAt: datetime

    providerName: str = ""
    expired: bool = False
    # None when the provider issues non-expiring tokens.
    expiresInSeconds: int | None = None
    refreshable: bool = False
    lastRefreshedAt: datetime | None = None
    lastError: str | None = None


class OAuthConnectRequest(BaseModel):
    scopes: list[str] = Field(default_factory=list)
    # Where the provider should send the user back. Defaults to the platform's
    # own callback, which is what a browser-driven flow wants.
    redirectUri: str | None = None


class OAuthCallbackRequest(BaseModel):
    state: str
    code: str


# ----------------------------------------------------------------- Webhooks
WebhookDirection = Literal["Incoming", "Outgoing"]


class WebhookOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    webhookId: str
    name: str
    direction: WebhookDirection = "Outgoing"
    endpoint: str = ""
    active: bool = True
    secretConfigured: bool = False
    retryCount: int = 3
    lastTriggeredAt: datetime | None = None

    description: str = ""
    events: list[str] = Field(default_factory=list)
    headers: dict = Field(default_factory=dict)
    retryBackoffSeconds: int = 2
    timeoutSeconds: int = 15
    successCount: int = 0
    failureCount: int = 0
    connectorId: str | None = None
    createdAt: datetime | None = None


class WebhookRequest(BaseModel):
    name: str = Field(default="", max_length=160)
    description: str = ""
    direction: WebhookDirection = "Outgoing"
    endpoint: str = ""
    active: bool = True
    events: list[str] = Field(default_factory=list)
    headers: dict = Field(default_factory=dict)
    retryCount: int = Field(default=3, ge=0, le=10)
    retryBackoffSeconds: int = Field(default=2, ge=0, le=300)
    timeoutSeconds: int = Field(default=15, ge=1, le=120)
    connectorId: str | None = None
    # Provide to set an explicit shared secret; omit and one is generated for a
    # new hook. Empty on update leaves the stored secret untouched.
    secret: str = ""
    # Generates a fresh secret on update, invalidating the old one.
    rotateSecret: bool = False


class WebhookDeliveryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    deliveryId: str
    webhookId: str
    event: str
    direction: WebhookDirection = "Outgoing"
    status: Literal["Succeeded", "Failed", "Rejected"] = "Failed"
    statusCode: int | None = None
    attempts: int = 1
    durationMs: int = 0
    requestBody: str = ""
    responseBody: str = ""
    error: str | None = None
    createdAt: datetime


class WebhookTestRequest(BaseModel):
    event: str = "integration.test"
    payload: dict = Field(default_factory=dict)


# ------------------------------------------------------------- API endpoint
class APIEndpointOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    endpointId: str
    name: str
    method: str = "GET"
    url: str = ""
    authenticated: bool = False
    timeoutSeconds: int = 30

    description: str = ""
    authType: str = "none"
    headers: dict = Field(default_factory=dict)
    connectorId: str | None = None
    lastCalledAt: datetime | None = None
    callCount: int = 0
    createdAt: datetime | None = None


class APIEndpointRequest(BaseModel):
    name: str = Field(default="", max_length=160)
    description: str = ""
    method: Literal["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"] = "GET"
    url: str = ""
    authType: Literal["none", "bearer", "basic", "header"] = "none"
    credentials: dict = Field(default_factory=dict)
    headers: dict = Field(default_factory=dict)
    timeoutSeconds: int = Field(default=30, ge=1, le=300)
    connectorId: str | None = None


# --------------------------------------------------------- Synchronisation
SyncStatus = Literal["Idle", "Running", "Completed", "Failed"]


class SyncJobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    jobId: str
    connectorId: str
    status: SyncStatus = "Idle"
    startedAt: datetime
    completedAt: datetime | None = None
    recordsProcessed: int = 0
    errorMessage: str | None = None

    connectorName: str = ""
    durationMs: int = 0
    detail: list = Field(default_factory=list)
    triggeredBy: str = "system"


# ------------------------------------------------------------------ Health
class IntegrationHealthOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    integrationId: str
    status: Literal["Healthy", "Warning", "Critical"] = "Healthy"
    latencyMs: int = 0
    availabilityPercent: float = 100.0
    lastCheckedAt: datetime

    kind: str = "connector"
    label: str = ""
    detail: str = ""
    checksTotal: int = 0
    consecutiveFailures: int = 0


# --------------------------------------------------------------- Dashboard
class IntegrationDashboardOut(BaseModel):
    totalMCPServers: int = 0
    activeMCPServers: int = 0
    installedConnectors: int = 0
    connectedProviders: int = 0
    marketplaceAssets: int = 0
    webhooks: int = 0
    runningSyncJobs: int = 0
    failedSyncJobs: int = 0

    # Operational extras the monitor renders alongside the eight required counts.
    availableConnectors: int = 0
    installedAssets: int = 0
    activeWebhooks: int = 0
    webhookFailures24h: int = 0
    webhookDeliveries24h: int = 0
    expiringTokens: int = 0
    healthyIntegrations: int = 0
    warningIntegrations: int = 0
    criticalIntegrations: int = 0
    averageLatencyMs: int = 0
    apiEndpoints: int = 0
    syncSuccessRate: float = 100.0
    lastSyncAt: datetime | None = None


ConnectorOut.model_rebuild()
