"""OAuth 2.0 connection management (Sprint 7).

This is a real authorization-code client, not a placeholder. `connect` builds a
genuine authorization URL — with `state` and, where the provider supports it, a
PKCE challenge — and returns it for the browser to visit. `callback` exchanges
the returned code at the provider's own token endpoint, reads the account
identity from the provider's userinfo endpoint, and stores the tokens. `refresh`
uses the stored refresh token against the same endpoint.

Client credentials are per-deployment and are read from the environment, using
one naming convention for every provider:

    OAUTH_<PROVIDER>_CLIENT_ID
    OAUTH_<PROVIDER>_CLIENT_SECRET     e.g. OAUTH_GITHUB_CLIENT_ID

with `INTEGRATION_OAUTH_REDIRECT_URI` (or `PUBLIC_BASE_URL`) supplying the
callback. A provider without credentials is reported as `configured: false` and
`connect` refuses with the exact variable names to set — an authorize window
that fails at the provider is worse than a clear refusal here.

Nothing about a token is ever serialised outward. The API returns the granted
scopes, the expiry and whether a refresh token is held.
"""

from __future__ import annotations

import base64
import hashlib
import logging
import os
import secrets
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.integration import OAuthConnection, OAuthFlow
from app.services.event_bus import event_bus
from app.services.platform_service import record_audit

log = logging.getLogger(__name__)

TIMEOUT_SECONDS = 20.0
# A user has this long to complete consent before the nonce is refused.
FLOW_TTL = timedelta(minutes=15)
# Tokens inside this window are reported as expiring so they can be refreshed
# before whatever depends on them starts failing.
EXPIRY_WARNING = timedelta(days=3)
DEFAULT_REDIRECT = "http://localhost:8000/api/v1/integrations/oauth/callback"


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


@dataclass(frozen=True)
class ProviderSpec:
    provider_id: str
    name: str
    category: str
    authorization_url: str
    token_url: str
    scopes: tuple[str, ...]
    supports_pkce: bool = False
    icon: str = ""
    # Endpoint and field used to name the connected account.
    userinfo_url: str = ""
    account_fields: tuple[str, ...] = ("email", "name", "login")
    # Extra parameters the provider needs on the authorize call.
    extra_authorize: dict[str, str] = field(default_factory=dict)
    # Some providers (Slack) return the identity inside the token response.
    identity_in_token: tuple[str, ...] = ()


PROVIDERS: tuple[ProviderSpec, ...] = (
    ProviderSpec(
        provider_id="google",
        name="Google",
        category="Productivity",
        icon="google",
        authorization_url="https://accounts.google.com/o/oauth2/v2/auth",
        token_url="https://oauth2.googleapis.com/token",
        userinfo_url="https://www.googleapis.com/oauth2/v3/userinfo",
        scopes=("openid", "email", "profile"),
        supports_pkce=True,
        # Google only issues a refresh token when both are present.
        extra_authorize={"access_type": "offline", "prompt": "consent"},
    ),
    ProviderSpec(
        provider_id="microsoft",
        name="Microsoft",
        category="Productivity",
        icon="microsoft",
        authorization_url="https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
        token_url="https://login.microsoftonline.com/common/oauth2/v2.0/token",
        userinfo_url="https://graph.microsoft.com/v1.0/me",
        scopes=("openid", "email", "profile", "offline_access", "User.Read"),
        supports_pkce=True,
        account_fields=("userPrincipalName", "mail", "displayName"),
    ),
    ProviderSpec(
        provider_id="github",
        name="GitHub",
        category="Source Control",
        icon="github",
        authorization_url="https://github.com/login/oauth/authorize",
        token_url="https://github.com/login/oauth/access_token",
        userinfo_url="https://api.github.com/user",
        scopes=("read:user", "repo"),
        account_fields=("login", "name", "email"),
    ),
    ProviderSpec(
        provider_id="gitlab",
        name="GitLab",
        category="Source Control",
        icon="gitlab",
        authorization_url="https://gitlab.com/oauth/authorize",
        token_url="https://gitlab.com/oauth/token",
        userinfo_url="https://gitlab.com/api/v4/user",
        scopes=("read_user", "read_api"),
        supports_pkce=True,
        account_fields=("username", "name", "email"),
    ),
    ProviderSpec(
        provider_id="slack",
        name="Slack",
        category="Messaging",
        icon="slack",
        authorization_url="https://slack.com/oauth/v2/authorize",
        token_url="https://slack.com/api/oauth.v2.access",
        scopes=("channels:read", "chat:write", "users:read"),
        identity_in_token=("team.name", "authed_user.id"),
    ),
    ProviderSpec(
        provider_id="atlassian",
        name="Atlassian",
        category="ITSM",
        icon="atlassian",
        authorization_url="https://auth.atlassian.com/authorize",
        token_url="https://auth.atlassian.com/oauth/token",
        userinfo_url="https://api.atlassian.com/me",
        scopes=("read:jira-work", "read:confluence-content.summary", "offline_access"),
        account_fields=("email", "name"),
        extra_authorize={"audience": "api.atlassian.com", "prompt": "consent"},
    ),
    ProviderSpec(
        provider_id="salesforce",
        name="Salesforce",
        category="CRM",
        icon="salesforce",
        authorization_url="https://login.salesforce.com/services/oauth2/authorize",
        token_url="https://login.salesforce.com/services/oauth2/token",
        userinfo_url="https://login.salesforce.com/services/oauth2/userinfo",
        scopes=("api", "refresh_token"),
        supports_pkce=True,
        account_fields=("email", "preferred_username", "name"),
    ),
    ProviderSpec(
        provider_id="dropbox",
        name="Dropbox",
        category="Storage",
        icon="dropbox",
        authorization_url="https://www.dropbox.com/oauth2/authorize",
        token_url="https://api.dropboxapi.com/oauth2/token",
        scopes=("account_info.read", "files.metadata.read"),
        supports_pkce=True,
        extra_authorize={"token_access_type": "offline"},
    ),
    ProviderSpec(
        provider_id="box",
        name="Box",
        category="Storage",
        icon="box",
        authorization_url="https://account.box.com/api/oauth2/authorize",
        token_url="https://api.box.com/oauth2/token",
        userinfo_url="https://api.box.com/2.0/users/me",
        scopes=("root_readonly",),
        account_fields=("login", "name"),
    ),
    ProviderSpec(
        provider_id="notion",
        name="Notion",
        category="Productivity",
        icon="notion",
        authorization_url="https://api.notion.com/v1/oauth/authorize",
        token_url="https://api.notion.com/v1/oauth/token",
        scopes=(),
        extra_authorize={"owner": "user"},
        identity_in_token=("workspace_name", "owner.user.name"),
    ),
)

BY_ID: dict[str, ProviderSpec] = {p.provider_id: p for p in PROVIDERS}


def _env(provider_id: str, suffix: str) -> str:
    return os.environ.get(f"OAUTH_{provider_id.upper().replace('-', '_')}_{suffix}", "").strip()


def _redirect_uri() -> str:
    explicit = os.environ.get("INTEGRATION_OAUTH_REDIRECT_URI", "").strip()
    if explicit:
        return explicit
    base = os.environ.get("PUBLIC_BASE_URL", "").strip().rstrip("/")
    if base:
        return f"{base}/api/v1/integrations/oauth/callback"
    return DEFAULT_REDIRECT


def _dig(payload: dict, path: str):
    cursor = payload
    for part in path.split("."):
        if not isinstance(cursor, dict):
            return None
        cursor = cursor.get(part)
    return cursor


class OAuthService:
    # ----------------------------------------------------------- providers
    def spec(self, provider_id: str) -> ProviderSpec:
        provider = BY_ID.get(provider_id)
        if not provider:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"'{provider_id}' is not a supported OAuth provider.",
            )
        return provider

    def configured(self, provider: ProviderSpec) -> bool:
        return bool(_env(provider.provider_id, "CLIENT_ID"))

    def providers(self, db: Session) -> list[dict]:
        connected = {
            row.provider_id
            for row in db.scalars(
                select(OAuthConnection).where(OAuthConnection.connected.is_(True))
            )
        }
        return [
            {
                "providerId": p.provider_id,
                "name": p.name,
                "icon": p.icon or None,
                "authorizationUrl": p.authorization_url,
                "supportsPKCE": p.supports_pkce,
                "configured": self.configured(p),
                "configHint": (
                    ""
                    if self.configured(p)
                    else f"Set OAUTH_{p.provider_id.upper()}_CLIENT_ID and "
                    f"OAUTH_{p.provider_id.upper()}_CLIENT_SECRET to enable this provider."
                ),
                "scopes": list(p.scopes),
                "category": p.category,
                "connected": p.provider_id in connected,
            }
            for p in PROVIDERS
        ]

    # --------------------------------------------------------- connections
    def connections(self, db: Session) -> list[OAuthConnection]:
        return list(
            db.scalars(
                select(OAuthConnection)
                .where(OAuthConnection.connected.is_(True))
                .order_by(OAuthConnection.connected_at.desc())
            )
        )

    def get(self, db: Session, connection_id: str) -> OAuthConnection:
        row = db.scalar(
            select(OAuthConnection).where(OAuthConnection.connection_id == connection_id)
        )
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"OAuth connection '{connection_id}' was not found.",
            )
        return row

    def to_out(self, row: OAuthConnection) -> dict:
        provider = BY_ID.get(row.provider_id)
        expires_in: int | None = None
        expired = False
        if row.expires_at:
            delta = row.expires_at - _now()
            expires_in = int(delta.total_seconds())
            expired = expires_in <= 0
        return {
            "connectionId": row.connection_id,
            "providerId": row.provider_id,
            "accountName": row.account_name,
            "scopes": row.scopes or [],
            "connected": row.connected and not expired,
            "expiresAt": row.expires_at,
            "connectedAt": row.connected_at,
            "providerName": provider.name if provider else row.provider_id,
            "expired": expired,
            "expiresInSeconds": expires_in,
            "refreshable": bool(row.refresh_token),
            "lastRefreshedAt": row.last_refreshed_at,
            "lastError": row.last_error,
        }

    # ------------------------------------------------------------- connect
    def start(self, db: Session, provider_id: str, payload, actor: str, user_id=None) -> dict:
        """Begin an authorisation. Returns the URL the browser must visit."""
        provider = self.spec(provider_id)
        client_id = _env(provider_id, "CLIENT_ID")
        if not client_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"{provider.name} is not configured. Set "
                    f"OAUTH_{provider_id.upper()}_CLIENT_ID and "
                    f"OAUTH_{provider_id.upper()}_CLIENT_SECRET in the backend "
                    "environment, then try again."
                ),
            )

        scopes = payload.scopes or list(provider.scopes)
        redirect_uri = payload.redirectUri or _redirect_uri()
        state = secrets.token_urlsafe(24)

        verifier = ""
        params: dict[str, str] = {
            "response_type": "code",
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "state": state,
        }
        if scopes:
            # Slack's v2 flow calls the bot scope parameter `scope` too, so one
            # spelling covers every provider in the registry.
            params["scope"] = " ".join(scopes)
        params.update(provider.extra_authorize)

        if provider.supports_pkce:
            verifier = secrets.token_urlsafe(64)[:96]
            challenge = (
                base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
                .decode()
                .rstrip("=")
            )
            params["code_challenge"] = challenge
            params["code_challenge_method"] = "S256"

        self._prune_flows(db)
        db.add(
            OAuthFlow(
                state=state,
                provider_id=provider_id,
                code_verifier=verifier,
                redirect_uri=redirect_uri,
                scopes=scopes,
                created_by=actor,
                owner_id=user_id,
                expires_at=_now() + FLOW_TTL,
            )
        )
        db.commit()

        record_audit(
            db,
            actor=actor,
            action="oauth.connect.start",
            target=provider.name,
            resource="oauth",
            resource_id=provider_id,
        )
        return {
            "providerId": provider_id,
            "authorizationUrl": f"{provider.authorization_url}?{urlencode(params)}",
            "state": state,
            "redirectUri": redirect_uri,
            "scopes": scopes,
            "supportsPKCE": provider.supports_pkce,
        }

    def callback(self, db: Session, state: str, code: str) -> OAuthConnection:
        """Exchange the authorisation code and store the resulting connection."""
        flow = db.scalar(select(OAuthFlow).where(OAuthFlow.state == state))
        if not flow:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="That authorisation request is unknown or has already been used.",
            )
        if flow.expires_at and flow.expires_at < _now():
            db.delete(flow)
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="That authorisation request expired. Start the connection again.",
            )

        provider = self.spec(flow.provider_id)
        token = self._exchange(
            provider,
            {
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": flow.redirect_uri,
                **({"code_verifier": flow.code_verifier} if flow.code_verifier else {}),
            },
        )

        account_name, account_id = self._identity(provider, token)
        granted = (token.get("scope") or "").split() or flow.scopes or list(provider.scopes)

        # One connection per provider account. Re-authorising replaces the
        # tokens in place so anything already pointing at the connection keeps
        # working rather than being orphaned by a new id.
        row = db.scalar(
            select(OAuthConnection).where(
                OAuthConnection.provider_id == provider.provider_id,
                OAuthConnection.account_id == account_id,
            )
        ) if account_id else None

        if row is None:
            row = OAuthConnection(
                connection_id=public_id("oauth"),
                provider_id=provider.provider_id,
                created_by=flow.created_by,
                owner_id=flow.owner_id,
            )
            db.add(row)

        row.account_name = account_name
        row.account_id = account_id
        row.scopes = granted
        row.connected = True
        row.access_token = token.get("access_token", "")
        row.refresh_token = token.get("refresh_token", "") or row.refresh_token
        row.token_type = token.get("token_type", "Bearer")
        row.expires_at = self._expiry(token)
        row.connected_at = _now()
        row.disconnected_at = None
        row.last_error = None

        db.delete(flow)
        db.commit()
        db.refresh(row)

        record_audit(
            db,
            actor=row.created_by,
            action="oauth.connect",
            target=f"{provider.name} · {account_name}",
            resource="oauth",
            resource_id=row.connection_id,
            detail=f"Granted scopes: {', '.join(granted) or 'default'}",
        )
        event_bus.publish(
            f"Connected {provider.name} account '{account_name}'",
            channel="platform",
            level="success",
            source="integrations",
            meta={"connectionId": row.connection_id},
        )
        return row

    def disconnect(self, db: Session, connection_id: str, actor: str) -> OAuthConnection:
        row = self.get(db, connection_id)
        provider = BY_ID.get(row.provider_id)

        row.connected = False
        row.access_token = ""
        row.refresh_token = ""
        row.disconnected_at = _now()
        db.commit()
        db.refresh(row)

        record_audit(
            db,
            actor=actor,
            action="oauth.disconnect",
            target=f"{provider.name if provider else row.provider_id} · {row.account_name}",
            resource="oauth",
            resource_id=connection_id,
        )
        event_bus.publish(
            f"Disconnected {provider.name if provider else row.provider_id} account "
            f"'{row.account_name}'",
            channel="platform",
            level="warning",
            source="integrations",
        )
        return row

    # ------------------------------------------------------------- refresh
    def refresh(self, db: Session, connection_id: str, actor: str = "system") -> OAuthConnection:
        row = self.get(db, connection_id)
        if not row.refresh_token:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"{row.account_name or row.provider_id} did not issue a refresh token. "
                    "Reconnect the account to obtain a new one."
                ),
            )

        provider = self.spec(row.provider_id)
        try:
            token = self._exchange(
                provider,
                {"grant_type": "refresh_token", "refresh_token": row.refresh_token},
            )
        except HTTPException as exc:
            row.last_error = str(exc.detail)
            db.commit()
            raise

        row.access_token = token.get("access_token", row.access_token)
        # Rotating providers return a new refresh token; static ones do not.
        row.refresh_token = token.get("refresh_token") or row.refresh_token
        row.expires_at = self._expiry(token)
        row.last_refreshed_at = _now()
        row.last_error = None
        row.connected = True
        db.commit()
        db.refresh(row)

        record_audit(
            db,
            actor=actor,
            action="oauth.refresh",
            target=f"{provider.name} · {row.account_name}",
            resource="oauth",
            resource_id=connection_id,
        )
        return row

    def access_token(self, db: Session, connection_id: str) -> str:
        """A usable access token, refreshed first if it has expired."""
        row = db.scalar(
            select(OAuthConnection).where(OAuthConnection.connection_id == connection_id)
        )
        if not row or not row.connected:
            return ""
        if row.expires_at and row.expires_at <= _now() and row.refresh_token:
            try:
                row = self.refresh(db, connection_id)
            except HTTPException:
                return ""
        return row.access_token

    def expiring(self, db: Session) -> list[OAuthConnection]:
        """Connections whose token has expired or expires within the warning window."""
        cutoff = _now() + EXPIRY_WARNING
        return [
            row
            for row in self.connections(db)
            if row.expires_at is not None and row.expires_at <= cutoff
        ]

    # -------------------------------------------------------------- helpers
    def _exchange(self, provider: ProviderSpec, form: dict) -> dict:
        client_id = _env(provider.provider_id, "CLIENT_ID")
        client_secret = _env(provider.provider_id, "CLIENT_SECRET")
        body = {**form, "client_id": client_id, "client_secret": client_secret}

        try:
            with httpx.Client(timeout=TIMEOUT_SECONDS) as client:
                response = client.post(
                    provider.token_url,
                    data=body,
                    headers={"Accept": "application/json"},
                )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Could not reach {provider.name}'s token endpoint: {exc}",
            ) from exc

        try:
            payload = response.json()
        except ValueError:
            payload = {}

        if response.status_code >= 400 or "error" in payload or payload.get("ok") is False:
            detail = (
                payload.get("error_description")
                or payload.get("error")
                or response.text[:200]
                or f"HTTP {response.status_code}"
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"{provider.name} rejected the token request: {detail}",
            )

        if not payload.get("access_token"):
            # Slack nests the bot token; fall back to it before giving up.
            nested = _dig(payload, "authed_user.access_token")
            if nested:
                payload["access_token"] = nested
            else:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"{provider.name} returned no access token.",
                )
        return payload

    def _identity(self, provider: ProviderSpec, token: dict) -> tuple[str, str]:
        """The account's display name and stable id, read from the provider."""
        for path in provider.identity_in_token:
            value = _dig(token, path)
            if value:
                return str(value), str(_dig(token, "team.id") or value)

        if not provider.userinfo_url:
            return provider.name, ""

        try:
            with httpx.Client(timeout=TIMEOUT_SECONDS) as client:
                response = client.get(
                    provider.userinfo_url,
                    headers={
                        "Authorization": f"Bearer {token['access_token']}",
                        "Accept": "application/json",
                    },
                )
            payload = response.json() if response.status_code < 400 else {}
        except (httpx.HTTPError, ValueError):
            log.warning("Could not read identity from %s", provider.name, exc_info=True)
            payload = {}

        # Atlassian's /me returns an object; some others return a list of one.
        if isinstance(payload, list):
            payload = payload[0] if payload else {}
        if not isinstance(payload, dict):
            payload = {}

        name = next(
            (str(payload[key]) for key in provider.account_fields if payload.get(key)),
            provider.name,
        )
        account_id = str(payload.get("id") or payload.get("sub") or payload.get("account_id") or "")
        return name, account_id

    @staticmethod
    def _expiry(token: dict) -> datetime | None:
        expires_in = token.get("expires_in")
        try:
            seconds = int(expires_in)
        except (TypeError, ValueError):
            return None
        return _now() + timedelta(seconds=seconds)

    @staticmethod
    def _prune_flows(db: Session) -> None:
        for stale in db.scalars(select(OAuthFlow).where(OAuthFlow.expires_at < _now())):
            db.delete(stale)


oauth_service = OAuthService()
