"""Operational monitoring for every integration (Sprint 7).

`evaluate` probes each integration for real — a JSON-RPC round trip to an MCP
server, the connector's own health endpoint, the expiry on an OAuth token, the
delivery record of a webhook — and folds the result into a stored
`IntegrationHealth` row. Availability is `checks_ok / checks_total` across the
row's whole life, so it is a measurement rather than a restatement of the last
probe: one bad minute does not read as 0% availability, and one good one does
not erase a bad week.

Reads are cheap and do not probe. `health()` returns what the last evaluation
found; `evaluate()` is what goes out to the network, and the console calls it
explicitly. A dashboard that silently made thirty outbound calls on every page
load would be its own outage.

Thresholds, stated once here rather than scattered through the callers:

    Healthy   availability ≥ 95% and the last probe succeeded
    Warning   availability ≥ 80%, or a single recent failure
    Critical  availability < 80%, or two consecutive failures
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.integration import (
    APIEndpoint,
    AssetInstallation,
    Connector,
    IntegrationHealth,
    OAuthConnection,
    SyncJob,
    Webhook,
    WebhookDelivery,
)
from app.models.platform import MarketplaceListing, MCPServer
from app.services.connector_service import ConnectorError, connector_service
from app.services.oauth_service import oauth_service
from app.services.sync_service import sync_service
from app.services.webhook_service import webhook_service

log = logging.getLogger(__name__)

HEALTHY_THRESHOLD = 95.0
WARNING_THRESHOLD = 80.0
# A webhook needs at least this many deliveries before its success rate is
# treated as meaningful; one failure out of one is not a trend.
MIN_DELIVERIES_FOR_RATE = 3


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class IntegrationMonitor:
    # ---------------------------------------------------------------- reads
    def health(self, db: Session) -> list[IntegrationHealth]:
        return list(
            db.scalars(select(IntegrationHealth).order_by(IntegrationHealth.integration_id))
        )

    def to_out(self, row: IntegrationHealth) -> dict:
        return {
            "integrationId": row.integration_id,
            "status": row.status,
            "latencyMs": row.latency_ms,
            "availabilityPercent": round(row.availability_percent, 2),
            "lastCheckedAt": row.last_checked_at,
            "kind": row.kind,
            "label": row.label,
            "detail": row.detail,
            "checksTotal": row.checks_total,
            "consecutiveFailures": row.consecutive_failures,
        }

    # ------------------------------------------------------------- probing
    def evaluate(self, db: Session) -> list[IntegrationHealth]:
        """Probe every integration and update its health row."""
        rows: list[IntegrationHealth] = []
        rows.extend(self._probe_mcp_servers(db))
        rows.extend(self._probe_connectors(db))
        rows.extend(self._assess_webhooks(db))
        rows.extend(self._assess_oauth(db))
        self._prune(db, {row.integration_id for row in rows})
        db.commit()
        return rows

    def _probe_mcp_servers(self, db: Session) -> list[IntegrationHealth]:
        from app.services.mcp_service import mcp_service

        out: list[IntegrationHealth] = []
        for server in db.scalars(select(MCPServer)):
            key = f"mcp:{server.server_id}"

            if server.lifecycle == "Stopped" or not server.enabled:
                # A stopped server is not unhealthy — it is off. Recording a
                # failure would make deliberate downtime look like an incident.
                out.append(
                    self._record(
                        db, key, "mcp", server.name,
                        ok=None, latency=0, detail="Stopped",
                    )
                )
                continue

            result = mcp_service.health(db, server.server_id)
            out.append(
                self._record(
                    db,
                    key,
                    "mcp",
                    server.name,
                    ok=bool(result.get("available")),
                    latency=int(result.get("latencyMs", 0) or 0),
                    detail=result.get("error") or "tools/list responded",
                )
            )
        return out

    def _probe_connectors(self, db: Session) -> list[IntegrationHealth]:
        out: list[IntegrationHealth] = []
        for connector in db.scalars(select(Connector)):
            key = f"connector:{connector.connector_id}"

            if connector.status == "Disabled":
                out.append(
                    self._record(
                        db, key, "connector", connector.name,
                        ok=None, latency=0, detail="Disabled",
                    )
                )
                continue

            try:
                result = connector_service.probe(connector)
            except ConnectorError as exc:
                connector.status = "Error"
                connector.last_error = str(exc)
                out.append(
                    self._record(
                        db, key, "connector", connector.name,
                        ok=False, latency=0, detail=str(exc)[:400],
                    )
                )
                continue

            if connector.status == "Error":
                connector.status = "Installed"
                connector.last_error = None
            out.append(
                self._record(
                    db,
                    key,
                    "connector",
                    connector.name,
                    ok=True,
                    latency=int(result.get("latencyMs", 0)),
                    detail=str(result.get("detail", "Reachable"))[:400],
                )
            )
        return out

    def _assess_webhooks(self, db: Session) -> list[IntegrationHealth]:
        """Webhook health is its recent delivery record, not a synthetic ping.

        Calling an operator's endpoint just to see whether it answers would
        deliver an unsolicited request to a production system on every refresh.
        The deliveries already made are the better evidence.
        """
        out: list[IntegrationHealth] = []
        since = _now() - timedelta(days=7)

        for hook in db.scalars(select(Webhook)):
            key = f"webhook:{hook.webhook_id}"
            if not hook.active:
                out.append(
                    self._record(db, key, "webhook", hook.name, ok=None, latency=0, detail="Inactive")
                )
                continue

            deliveries = list(
                db.scalars(
                    select(WebhookDelivery).where(
                        WebhookDelivery.webhook_id == hook.webhook_id,
                        WebhookDelivery.created_at >= since,
                    )
                )
            )
            if not deliveries:
                out.append(
                    self._record(
                        db, key, "webhook", hook.name,
                        ok=None, latency=0, detail="No deliveries in the last 7 days",
                    )
                )
                continue

            succeeded = [d for d in deliveries if d.status == "Succeeded"]
            rate = len(succeeded) / len(deliveries) * 100
            latency = int(sum(d.duration_ms for d in deliveries) / len(deliveries))
            healthy = rate >= HEALTHY_THRESHOLD or len(deliveries) < MIN_DELIVERIES_FOR_RATE

            row = self._upsert(db, key, "webhook", hook.name)
            row.latency_ms = latency
            row.availability_percent = round(rate, 2)
            row.checks_total = len(deliveries)
            row.checks_ok = len(succeeded)
            row.consecutive_failures = 0 if healthy else 1
            row.status = self._verdict(rate, 0 if healthy else 1)
            row.detail = (
                f"{len(succeeded)}/{len(deliveries)} delivered in the last 7 days"
            )
            row.last_checked_at = _now()
            out.append(row)
        return out

    def _assess_oauth(self, db: Session) -> list[IntegrationHealth]:
        out: list[IntegrationHealth] = []
        for connection in oauth_service.connections(db):
            key = f"oauth:{connection.connection_id}"
            label = f"{connection.provider_id} · {connection.account_name}"

            if connection.expires_at is None:
                detail, ok = "Token does not expire", True
            else:
                remaining = connection.expires_at - _now()
                if remaining.total_seconds() <= 0:
                    ok = bool(connection.refresh_token)
                    detail = (
                        "Access token expired; a refresh token is held"
                        if ok
                        else "Access token expired and no refresh token is held — reconnect"
                    )
                else:
                    ok = True
                    detail = f"Token valid for {int(remaining.total_seconds() // 3600)}h"

            out.append(self._record(db, key, "oauth", label, ok=ok, latency=0, detail=detail))
        return out

    # -------------------------------------------------------------- upsert
    def _upsert(self, db: Session, key: str, kind: str, label: str) -> IntegrationHealth:
        row = db.scalar(
            select(IntegrationHealth).where(IntegrationHealth.integration_id == key)
        )
        if row is None:
            # The counters are set explicitly rather than left to the column
            # defaults: those are applied at INSERT, and this row is read and
            # incremented before it is flushed.
            row = IntegrationHealth(
                integration_id=key,
                kind=kind,
                label=label,
                status="Healthy",
                latency_ms=0,
                availability_percent=100.0,
                checks_total=0,
                checks_ok=0,
                consecutive_failures=0,
                detail="",
                last_checked_at=_now(),
            )
            db.add(row)
        row.kind = kind
        row.label = label
        return row

    def _record(
        self,
        db: Session,
        key: str,
        kind: str,
        label: str,
        *,
        ok: bool | None,
        latency: int,
        detail: str,
    ) -> IntegrationHealth:
        """Fold one probe into the rolling tally.

        `ok=None` means "deliberately off" — the row is refreshed so it stays
        visible, but the counters are untouched so downtime by choice never
        moves the availability figure.
        """
        row = self._upsert(db, key, kind, label)
        row.latency_ms = latency
        row.detail = detail
        row.last_checked_at = _now()

        if ok is None:
            # Off by choice reads as healthy-but-idle, never as an alert, and
            # the failure streak is reset so restarting does not inherit one.
            row.status = "Healthy"
            row.consecutive_failures = 0
            return row

        row.checks_total += 1
        if ok:
            row.checks_ok += 1
            row.consecutive_failures = 0
        else:
            row.consecutive_failures += 1

        row.availability_percent = (
            round(row.checks_ok / row.checks_total * 100, 2) if row.checks_total else 100.0
        )
        row.status = self._verdict(row.availability_percent, row.consecutive_failures)
        return row

    @staticmethod
    def _verdict(availability: float, consecutive_failures: int) -> str:
        if consecutive_failures >= 2 or availability < WARNING_THRESHOLD:
            return "Critical"
        if consecutive_failures or availability < HEALTHY_THRESHOLD:
            return "Warning"
        return "Healthy"

    @staticmethod
    def _prune(db: Session, live_keys: set[str]) -> None:
        """Drop health rows whose integration no longer exists."""
        for row in db.scalars(select(IntegrationHealth)):
            if row.integration_id not in live_keys:
                db.delete(row)

    # ------------------------------------------------------------ dashboard
    def dashboard(self, db: Session) -> dict:
        count = lambda model, *where: db.scalar(  # noqa: E731
            select(func.count()).select_from(model).where(*where)
        ) or 0

        total_mcp = count(MCPServer)
        active_mcp = count(MCPServer, MCPServer.lifecycle == "Running")
        connectors = count(Connector)
        webhooks = count(Webhook)
        active_webhooks = count(Webhook, Webhook.active.is_(True))

        sync_stats = sync_service.statistics(db)
        webhook_stats = webhook_service.failure_stats(db)

        health_rows = self.health(db)
        latencies = [row.latency_ms for row in health_rows if row.latency_ms > 0]

        return {
            # The eight the brief requires.
            "totalMCPServers": total_mcp,
            "activeMCPServers": active_mcp,
            "installedConnectors": connectors,
            "connectedProviders": count(OAuthConnection, OAuthConnection.connected.is_(True)),
            "marketplaceAssets": count(MarketplaceListing),
            "webhooks": webhooks,
            "runningSyncJobs": sync_stats["running"],
            "failedSyncJobs": sync_stats["failed"],
            # Operational extras the monitor renders alongside them.
            "availableConnectors": len(connector_service.catalogue(db)),
            "installedAssets": count(AssetInstallation),
            "activeWebhooks": active_webhooks,
            "webhookFailures24h": webhook_stats["failures"],
            "webhookDeliveries24h": webhook_stats["deliveries"],
            "expiringTokens": len(oauth_service.expiring(db)),
            "healthyIntegrations": sum(1 for r in health_rows if r.status == "Healthy"),
            "warningIntegrations": sum(1 for r in health_rows if r.status == "Warning"),
            "criticalIntegrations": sum(1 for r in health_rows if r.status == "Critical"),
            "averageLatencyMs": int(sum(latencies) / len(latencies)) if latencies else 0,
            "apiEndpoints": count(APIEndpoint),
            "syncSuccessRate": sync_stats["successRate"],
            "lastSyncAt": sync_stats["lastSyncAt"],
        }

    def quota(self, db: Session) -> list[dict]:
        """Per-connector API consumption over the last 24 hours.

        Derived from the sync jobs actually run — the platform cannot see a
        vendor's own rate-limit counter, so it reports its own usage and says
        so, rather than inventing a percentage of an unknown ceiling.
        """
        since = _now() - timedelta(hours=24)
        rows = db.execute(
            select(
                SyncJob.connector_id,
                func.count(),
                func.sum(SyncJob.records_processed),
                func.avg(SyncJob.duration_ms),
            )
            .where(SyncJob.started_at >= since)
            .group_by(SyncJob.connector_id)
        ).all()

        names = {
            row.connector_id: row.name for row in db.scalars(select(Connector))
        }
        return [
            {
                "connectorId": connector_id,
                "connectorName": names.get(connector_id, connector_id),
                "calls24h": calls,
                "records24h": int(records or 0),
                "averageDurationMs": int(avg_duration or 0),
            }
            for connector_id, calls, records, avg_duration in rows
        ]


integration_monitor = IntegrationMonitor()
