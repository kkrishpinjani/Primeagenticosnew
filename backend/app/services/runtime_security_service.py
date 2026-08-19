"""Runtime Threat Detection & MCP Security Center (Sprint 14).

Agent/workflow anomalies, stuck executions and SLA breaches are real
`runtime.RuntimeAlert` rows Sprint 5's `runtime_service` already raises —
and Sprint 10's `guardrail_service` escalates its own High/Critical safety
findings into that same table via `runtime_service.raise_alert()`, so a
fresh `evaluate_alerts()` + `alerts()` pass already surfaces both
operational and security threats through one real, unified feed.

MCP and connector "trust level" is not a fabricated score — it is derived
from real, inspectable state: whether the server/connector actually carries
credentials, its real connection status, and (for MCP) its real transport —
`stdio` is flagged low-trust because `app/models/platform.py`'s own
docstring documents it as an RCE risk that this platform's `mcp_service`
refuses to start.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.integration import Connector, IntegrationHealth
from app.models.platform import MCPServer
from app.services.guardrail_service import guardrail_service
from app.services.runtime_service import runtime_service


class RuntimeSecurityService:
    def alerts(self, db: Session, include_acknowledged: bool = True, limit: int = 200) -> list[dict]:
        # Refresh both real detectors before reading, same as
        # `guardrail_service.events()` refreshing before every read.
        runtime_service.evaluate_alerts(db)
        guardrail_service.scan_recent(db)
        rows = runtime_service.alerts(db, include_acknowledged=include_acknowledged, limit=limit)
        return [runtime_service.alert_out(a) for a in rows]

    def acknowledge(self, db: Session, alert_id: str, user: str) -> dict:
        alert = runtime_service.acknowledge(db, alert_id, user)
        return runtime_service.alert_out(alert)

    # ------------------------------------------------------------- MCP / connectors
    def _mcp_trust(self, server: MCPServer) -> str:
        if server.transport != "http":
            return "Low"
        if not server.auth_token:
            return "Low"
        if server.lifecycle == "Running" and server.status == "Connected":
            return "High"
        return "Medium"

    def _connector_trust(self, connector: Connector) -> str:
        if connector.status == "Error" or connector.last_error:
            return "Low"
        if not connector.credentials:
            return "Low"
        if connector.status == "Installed":
            return "High"
        return "Medium"

    def mcp_security(self, db: Session) -> list[dict]:
        health_by_id = {
            h.integration_id: h
            for h in db.scalars(select(IntegrationHealth).where(IntegrationHealth.kind == "mcp"))
        }
        out = []
        for server in db.scalars(select(MCPServer)):
            health = health_by_id.get(f"mcp:{server.server_id}")
            out.append(
                {
                    "serverId": server.server_id,
                    "name": server.name,
                    "transport": server.transport,
                    "lifecycle": server.lifecycle,
                    "trustLevel": self._mcp_trust(server),
                    "authenticated": bool(server.auth_token),
                    "toolCount": server.tool_count,
                    "availabilityPercent": health.availability_percent if health else None,
                    "lastError": server.last_error,
                    "lastSeenAt": server.last_seen_at,
                }
            )
        return out

    def connector_security(self, db: Session) -> list[dict]:
        out = []
        for connector in db.scalars(select(Connector)):
            out.append(
                {
                    "connectorId": connector.connector_id,
                    "name": connector.name,
                    "category": connector.category,
                    "status": connector.status,
                    "trustLevel": self._connector_trust(connector),
                    "hasCredentials": bool(connector.credentials),
                    "lastSyncAt": connector.last_sync_at,
                    "lastError": connector.last_error,
                }
            )
        return out

    def integrations(self, db: Session) -> dict:
        return {"mcpServers": self.mcp_security(db), "connectors": self.connector_security(db)}


runtime_security_service = RuntimeSecurityService()
