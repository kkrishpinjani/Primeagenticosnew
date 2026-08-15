"""Integration Hub endpoints (Sprint 7).

Everything lives under `/api/v1/integrations/*`, matching the paths the frontend
service layer calls. Two routes deliberately break the platform's usual auth
rules, and both are load-bearing:

* **`POST /integrations/webhooks/incoming/<slug>`** takes no bearer token. An
  upstream system — GitHub, ServiceNow — cannot hold a platform session. It is
  authenticated instead by the HMAC signature the webhook service verifies in
  constant time, and an unsigned request is recorded and refused.
* **`GET /integrations/oauth/callback`** takes no bearer token either, because
  the provider redirects a browser to it. It is authenticated by the one-shot
  `state` nonce minted when the flow started.

Everything else requires a session. Mutating routes require the administrator
role: installing a connector or registering an MCP server changes what the whole
platform can reach, which is not an ordinary user's decision.
"""

from __future__ import annotations

from django.http import HttpResponse
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from app.schemas.integration import (
    APIEndpointRequest,
    AssetRateRequest,
    ConnectorInstallRequest,
    MCPServerRequest,
    OAuthConnectRequest,
    WebhookRequest,
    WebhookTestRequest,
)
from app.services.connector_service import connector_service
from app.services.integration_monitor import integration_monitor
from app.services.marketplace_service import asset_marketplace_service
from app.services.mcp_service import mcp_service
from app.services.oauth_service import oauth_service
from app.services.sync_service import sync_service
from app.services.webhook_service import AVAILABLE_EVENTS, webhook_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class IntegrationView(ServiceView):
    """Read access for any signed-in user; the write routes add `IsAdmin`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"

    @property
    def public_base(self) -> str:
        """This deployment's externally reachable origin.

        Taken from the request rather than configuration so the incoming webhook
        URL shown in the console is the one that actually resolves, whichever
        host the operator reached the API on.
        """
        return self.request.build_absolute_uri("/").rstrip("/")


class AdminIntegrationView(IntegrationView):
    permission_classes = [IsAdmin]


# ==================================================================== Dashboard
class IntegrationDashboardView(IntegrationView):
    def get(self, request):
        return Response(integration_monitor.dashboard(self.db))


class IntegrationHealthView(IntegrationView):
    def get(self, request):
        rows = integration_monitor.health(self.db)
        return Response({"health": [integration_monitor.to_out(r) for r in rows]})


class IntegrationHealthEvaluateView(AdminIntegrationView):
    """Probe every integration now instead of waiting for the next evaluation."""

    def post(self, request):
        rows = integration_monitor.evaluate(self.db)
        return Response(
            {
                "evaluated": len(rows),
                "health": [integration_monitor.to_out(r) for r in rows],
            }
        )


class IntegrationQuotaView(IntegrationView):
    def get(self, request):
        return Response({"quota": integration_monitor.quota(self.db)})


# ================================================================= MCP servers
class MCPServerListView(IntegrationView):
    def get(self, request):
        servers = [
            mcp_service.to_integration_out(s) for s in mcp_service.list_servers(self.db)
        ]
        return Response({"servers": servers})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        server = mcp_service.register(
            self.db, parse(MCPServerRequest, request), created_by=self.actor
        )
        return Response(
            mcp_service.to_integration_out(server), status=status.HTTP_201_CREATED
        )


class MCPServerDetailView(AdminIntegrationView):
    def get(self, request, server_id):
        return Response(mcp_service.to_integration_out(mcp_service.get(self.db, server_id)))

    def put(self, request, server_id):
        server = mcp_service.apply(self.db, server_id, parse(MCPServerRequest, request))
        return Response(mcp_service.to_integration_out(server))

    patch = put

    def delete(self, request, server_id):
        mcp_service.delete(self.db, server_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MCPServerStartView(AdminIntegrationView):
    def post(self, request, server_id):
        return Response(mcp_service.to_integration_out(mcp_service.start(self.db, server_id)))


class MCPServerStopView(AdminIntegrationView):
    def post(self, request, server_id):
        return Response(mcp_service.to_integration_out(mcp_service.stop(self.db, server_id)))


class MCPServerRestartView(AdminIntegrationView):
    def post(self, request, server_id):
        return Response(mcp_service.to_integration_out(mcp_service.restart(self.db, server_id)))


class MCPServerCapabilitiesView(IntegrationView):
    def get(self, request, server_id):
        return Response(mcp_service.capabilities(self.db, server_id))

    post = get


class MCPServerHealthView(IntegrationView):
    def get(self, request, server_id):
        return Response(mcp_service.health(self.db, server_id))


# ================================================================== Connectors
class ConnectorListView(IntegrationView):
    def get(self, request):
        return Response({"connectors": connector_service.catalogue(self.db)})


class ConnectorDetailView(AdminIntegrationView):
    def get(self, request, connector_id):
        row = connector_service.get(self.db, connector_id)
        from app.services.connector_service import BY_SLUG

        return Response(connector_service.to_out(BY_SLUG.get(row.slug), row))

    def put(self, request, connector_id):
        row = connector_service.configure(
            self.db, connector_id, parse(ConnectorInstallRequest, request), self.actor
        )
        from app.services.connector_service import BY_SLUG

        return Response(connector_service.to_out(BY_SLUG.get(row.slug), row))

    def delete(self, request, connector_id):
        connector_service.uninstall(self.db, connector_id, self.actor)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ConnectorInstallView(AdminIntegrationView):
    """`connector_id` here is the catalogue slug — nothing is installed yet."""

    def post(self, request, connector_id):
        row = connector_service.install(
            self.db, connector_id, parse(ConnectorInstallRequest, request), self.actor
        )
        from app.services.connector_service import BY_SLUG

        return Response(
            connector_service.to_out(BY_SLUG.get(row.slug), row),
            status=status.HTTP_201_CREATED,
        )


class ConnectorSyncView(AdminIntegrationView):
    def post(self, request, connector_id):
        job = sync_service.run(self.db, connector_id, self.actor)
        return Response(sync_service.to_out(self.db, job))


class ConnectorTestView(AdminIntegrationView):
    def post(self, request, connector_id):
        return Response(connector_service.test(self.db, connector_id))


class ConnectorEnableView(AdminIntegrationView):
    def post(self, request, connector_id):
        enabled = bool((request.data or {}).get("enabled", True))
        row = connector_service.set_enabled(self.db, connector_id, enabled, self.actor)
        from app.services.connector_service import BY_SLUG

        return Response(connector_service.to_out(BY_SLUG.get(row.slug), row))


# ================================================================= Marketplace
class MarketplaceView(IntegrationView):
    def get(self, request):
        assets = asset_marketplace_service.assets(
            self.db,
            asset_type=request.query_params.get("type"),
            search=request.query_params.get("q"),
        )
        return Response(
            {
                "assets": [asset_marketplace_service.to_out(self.db, a) for a in assets],
                "counts": asset_marketplace_service.counts(self.db),
            }
        )


class MarketplaceInstalledView(IntegrationView):
    def get(self, request):
        rows = asset_marketplace_service.installations(self.db)
        return Response(
            {
                "installations": [
                    asset_marketplace_service.installation_out(self.db, r) for r in rows
                ]
            }
        )


class MarketplaceAssetDetailView(IntegrationView):
    def get(self, request, asset_id):
        listing = asset_marketplace_service.get(self.db, asset_id)
        return Response(
            {
                **asset_marketplace_service.to_out(self.db, listing),
                "ratings": [
                    {
                        "actor": r.actor,
                        "score": r.score,
                        "comment": r.comment,
                        "createdAt": r.created_at,
                    }
                    for r in asset_marketplace_service.ratings(self.db, asset_id)
                ],
            }
        )

    def delete(self, request, asset_id):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        return Response(asset_marketplace_service.uninstall(self.db, asset_id, self.actor))


class MarketplaceInstallView(AdminIntegrationView):
    def post(self, request, asset_id):
        return Response(
            asset_marketplace_service.install(self.db, asset_id, self.actor),
            status=status.HTTP_201_CREATED,
        )


class MarketplaceUpdateView(AdminIntegrationView):
    def post(self, request, asset_id):
        return Response(asset_marketplace_service.update(self.db, asset_id, self.actor))


class MarketplaceRateView(IntegrationView):
    """Any signed-in user may rate; rating is a per-user opinion, not an admin act."""

    def post(self, request, asset_id):
        payload = parse(AssetRateRequest, request)
        return Response(
            asset_marketplace_service.rate(
                self.db, asset_id, payload.rating, payload.comment, self.actor
            )
        )


# ======================================================================= OAuth
class OAuthProvidersView(IntegrationView):
    def get(self, request):
        return Response({"providers": oauth_service.providers(self.db)})


class OAuthConnectionsView(IntegrationView):
    def get(self, request):
        rows = oauth_service.connections(self.db)
        return Response({"connections": [oauth_service.to_out(r) for r in rows]})


class OAuthConnectView(AdminIntegrationView):
    """Start an authorisation. Returns the URL the browser must visit."""

    def post(self, request, provider_id):
        payload = parse(OAuthConnectRequest, request)
        user_id = getattr(request.user, "id", None)
        return Response(
            oauth_service.start(self.db, provider_id, payload, self.actor, user_id)
        )


class OAuthDisconnectView(AdminIntegrationView):
    def post(self, request, connection_id):
        row = oauth_service.disconnect(self.db, connection_id, self.actor)
        return Response(oauth_service.to_out(row))


class OAuthRefreshView(AdminIntegrationView):
    def post(self, request, connection_id):
        row = oauth_service.refresh(self.db, connection_id, self.actor)
        return Response(oauth_service.to_out(row))


class OAuthCallbackView(ServiceView):
    """Where the provider sends the browser back.

    Unauthenticated by necessity — this is a redirect target, not an API call —
    and secured by the single-use `state` nonce instead. It answers with a small
    HTML page rather than JSON because a human is looking at it.
    """

    authentication_classes: list = []
    permission_classes = [AllowAny]

    def get(self, request):
        error = request.query_params.get("error")
        if error:
            return _callback_page(
                False,
                request.query_params.get("error_description") or error,
            )

        state = request.query_params.get("state", "")
        code = request.query_params.get("code", "")
        if not (state and code):
            return _callback_page(False, "The provider did not return an authorisation code.")

        try:
            connection = oauth_service.callback(self.db, state, code)
        except Exception as exc:  # noqa: BLE001 - the browser needs the reason
            return _callback_page(False, str(getattr(exc, "detail", exc)))

        return _callback_page(
            True, f"{connection.provider_id} connected as {connection.account_name}."
        )

    def finalize_response(self, request, response, *args, **kwargs):
        # A plain HttpResponse bypasses DRF's renderer negotiation, so this
        # deliberately skips `super()`. `dispatch` closes the session either way.
        self._close_db()
        return response


def _callback_page(success: bool, message: str) -> HttpResponse:
    tone = "#16a34a" if success else "#dc2626"
    title = "Connected" if success else "Connection failed"
    body = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>{title} · PrimeAgenticOS</title>
<meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#0b1020;
color:#e6e9f2;display:grid;place-items:center;height:100vh;margin:0">
  <div style="max-width:34rem;padding:2.5rem;text-align:center">
    <div style="font-size:2rem;font-weight:700;color:{tone};margin-bottom:.75rem">{title}</div>
    <p style="opacity:.8;line-height:1.6">{message}</p>
    <p style="opacity:.6;font-size:.875rem;margin-top:2rem">
      You can close this window and return to the Integration Hub.</p>
  </div>
  <script>if (window.opener) {{ window.opener.postMessage(
    {{ source: 'primeagenticos-oauth', success: {str(success).lower()} }}, '*'); }}</script>
</body></html>"""
    return HttpResponse(body, content_type="text/html; charset=utf-8")


# ==================================================================== Webhooks
class WebhookListView(IntegrationView):
    def get(self, request):
        rows = webhook_service.list(self.db, request.query_params.get("direction"))
        return Response(
            {
                "webhooks": [webhook_service.to_out(r) for r in rows],
                "availableEvents": list(AVAILABLE_EVENTS),
            }
        )

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        row = webhook_service.create(
            self.db, parse(WebhookRequest, request), self.actor, self.public_base
        )
        return Response(webhook_service.to_out(row), status=status.HTTP_201_CREATED)


class WebhookDetailView(AdminIntegrationView):
    def get(self, request, webhook_id):
        return Response(webhook_service.to_out(webhook_service.get(self.db, webhook_id)))

    def put(self, request, webhook_id):
        row = webhook_service.update(
            self.db, webhook_id, parse(WebhookRequest, request), self.actor, self.public_base
        )
        return Response(webhook_service.to_out(row))

    patch = put

    def delete(self, request, webhook_id):
        webhook_service.delete(self.db, webhook_id, self.actor)
        return Response(status=status.HTTP_204_NO_CONTENT)


class WebhookTestView(AdminIntegrationView):
    def post(self, request, webhook_id):
        payload = parse(WebhookTestRequest, request)
        return Response(
            webhook_service.test(
                self.db,
                webhook_id,
                payload.event,
                payload.payload or {"message": "Test delivery from PrimeAgenticOS"},
                self.actor,
            )
        )


class WebhookSecretView(AdminIntegrationView):
    """Reveals the shared secret once, on an audited request."""

    def post(self, request, webhook_id):
        secret = webhook_service.reveal_secret(self.db, webhook_id, self.actor)
        return Response({"webhookId": webhook_id, "secret": secret})


class WebhookDeliveriesView(IntegrationView):
    def get(self, request, webhook_id=None):
        rows = webhook_service.deliveries(self.db, webhook_id, _int(request, "limit", 100))
        return Response(
            {
                "deliveries": [
                    {
                        "deliveryId": r.delivery_id,
                        "webhookId": r.webhook_id,
                        "event": r.event,
                        "direction": r.direction,
                        "status": r.status,
                        "statusCode": r.status_code,
                        "attempts": r.attempts,
                        "durationMs": r.duration_ms,
                        "requestBody": r.request_body,
                        "responseBody": r.response_body,
                        "error": r.error,
                        "createdAt": r.created_at,
                    }
                    for r in rows
                ]
            }
        )


class WebhookIncomingView(ServiceView):
    """Public receiver for an inbound webhook, authenticated by HMAC signature."""

    authentication_classes: list = []
    permission_classes = [AllowAny]

    def post(self, request, slug):
        from app.services.webhook_service import SIGNATURE_HEADER

        signature = request.headers.get(SIGNATURE_HEADER, "")
        # `request.body` rather than `request.data`: the signature covers the
        # exact bytes that were sent, and re-serialising a parsed dict would not
        # reproduce them.
        result = webhook_service.receive(self.db, slug, request.body, signature)
        return Response(result)


# ==================================================================== Sync jobs
class SyncJobListView(IntegrationView):
    def get(self, request):
        rows = sync_service.jobs(
            self.db, request.query_params.get("connectorId"), _int(request, "limit", 100)
        )
        return Response(
            {
                "jobs": [sync_service.to_out(self.db, r) for r in rows],
                "statistics": sync_service.statistics(self.db),
            }
        )


class SyncJobDetailView(IntegrationView):
    def get(self, request, job_id):
        return Response(sync_service.to_out(self.db, sync_service.get(self.db, job_id)))


class SyncRunDueView(AdminIntegrationView):
    """Synchronise every connector whose schedule has elapsed."""

    def post(self, request):
        jobs = sync_service.run_due(self.db, self.actor)
        return Response({"jobs": [sync_service.to_out(self.db, j) for j in jobs]})


# ================================================================ API endpoints
class APIEndpointListView(IntegrationView):
    def get(self, request):
        from sqlalchemy import select

        from app.models.integration import APIEndpoint

        rows = list(self.db.scalars(select(APIEndpoint).order_by(APIEndpoint.created_at.desc())))
        return Response({"endpoints": [_endpoint_out(r) for r in rows]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()

        from app.models.agent import public_id
        from app.models.integration import APIEndpoint

        payload = parse(APIEndpointRequest, request)
        row = APIEndpoint(
            endpoint_id=public_id("api"),
            name=payload.name,
            description=payload.description,
            method=payload.method,
            url=payload.url,
            auth_type=payload.authType,
            credentials={k: v for k, v in payload.credentials.items() if v},
            headers=payload.headers,
            timeout_seconds=payload.timeoutSeconds,
            connector_id=payload.connectorId,
        )
        self.db.add(row)
        self.db.commit()
        self.db.refresh(row)
        return Response(_endpoint_out(row), status=status.HTTP_201_CREATED)


class APIEndpointDetailView(AdminIntegrationView):
    def delete(self, request, endpoint_id):
        from sqlalchemy import select

        from app.models.integration import APIEndpoint

        row = self.db.scalar(
            select(APIEndpoint).where(APIEndpoint.endpoint_id == endpoint_id)
        )
        if row:
            self.db.delete(row)
            self.db.commit()
        return Response(status=status.HTTP_204_NO_CONTENT)


class APIEndpointCallView(AdminIntegrationView):
    """Invoke a registered endpoint through the gateway. A real HTTP request."""

    def post(self, request, endpoint_id):
        import time

        import httpx
        from sqlalchemy import select

        from app.models.integration import APIEndpoint

        row = self.db.scalar(
            select(APIEndpoint).where(APIEndpoint.endpoint_id == endpoint_id)
        )
        if not row:
            return Response(
                {"detail": f"API endpoint '{endpoint_id}' was not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        headers = dict(row.headers or {})
        auth = None
        creds = row.credentials or {}
        if row.auth_type == "bearer" and creds.get("token"):
            headers["Authorization"] = f"Bearer {creds['token']}"
        elif row.auth_type == "header" and creds.get("value"):
            headers[creds.get("header", "Authorization")] = creds["value"]
        elif row.auth_type == "basic":
            auth = (creds.get("username", ""), creds.get("password", ""))

        started = time.perf_counter()
        try:
            with httpx.Client(timeout=row.timeout_seconds, follow_redirects=True) as client:
                response = client.request(
                    row.method,
                    row.url,
                    headers=headers,
                    json=(request.data or None) if row.method != "GET" else None,
                    auth=auth,
                )
        except httpx.HTTPError as exc:
            return Response(
                {"endpointId": endpoint_id, "success": False, "error": str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        elapsed = max(int((time.perf_counter() - started) * 1000), 1)
        from datetime import UTC, datetime

        row.last_called_at = datetime.now(UTC).replace(tzinfo=None)
        row.call_count += 1
        self.db.commit()

        return Response(
            {
                "endpointId": endpoint_id,
                "success": response.status_code < 400,
                "statusCode": response.status_code,
                "durationMs": elapsed,
                "body": response.text[:4000],
            }
        )


def _endpoint_out(row) -> dict:
    return {
        "endpointId": row.endpoint_id,
        "name": row.name,
        "method": row.method,
        "url": row.url,
        "authenticated": row.auth_type != "none" and bool(row.credentials),
        "timeoutSeconds": row.timeout_seconds,
        "description": row.description,
        "authType": row.auth_type,
        "headers": row.headers or {},
        "connectorId": row.connector_id,
        "lastCalledAt": row.last_called_at,
        "callCount": row.call_count,
        "createdAt": row.created_at,
    }


# ---------------------------------------------------------------- helpers
def _int(request, name: str, fallback: int) -> int:
    try:
        return int(request.query_params.get(name, fallback))
    except (TypeError, ValueError):
        return fallback


def _forbidden() -> Response:
    """Used by the views that read for anyone but write for administrators only."""
    return Response(
        {"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN
    )
