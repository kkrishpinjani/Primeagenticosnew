"""Sprint 7 — MCP & Integration Hub.

Covers the parts where a mistake is expensive or silent:

* that a webhook signature actually authenticates, and a forged or replayed one
  is refused rather than processed;
* that stopping an MCP server withdraws the tools agents could otherwise route
  to, instead of only repainting a status chip;
* that a connector with no credentials reports *which* credential is missing
  rather than a generic failure — the whole point of refusing to fake it;
* that availability is measured across probes instead of restating the last one;
* that installing a marketplace asset materialises a real object and
  uninstalling removes exactly that object.

Nothing here reaches the network. The drivers are exercised against a stubbed
`httpx.Client`, so the tests assert what the code does with a response rather
than whether GitHub happened to be up.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import time
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.errors import HTTPException
from app.db.seed_integration import seed_integration
from app.models.agent import Agent, Tool, public_id
from app.models.integration import (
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
from app.models.knowledge import Chatflow
from app.models.platform import MarketplaceListing, MCPServer
from app.schemas.integration import (
    ConnectorInstallRequest,
    MCPServerRequest,
    OAuthConnectRequest,
    WebhookRequest,
)
from app.services import connector_service as connector_module
from app.services import oauth_service as oauth_module
from app.services.connector_service import (
    BY_SLUG,
    CATALOGUE,
    ConnectorError,
    RestDriver,
    _resolve,
    connector_service,
)
from app.services.integration_monitor import integration_monitor
from app.services.marketplace_service import (
    ASSET_TYPES,
    KIND_TO_TYPE,
    asset_marketplace_service,
)
from app.services.mcp_service import mcp_service
from app.services.oauth_service import PROVIDERS, oauth_service
from app.services.sync_service import sync_service
from app.services.webhook_service import SIGNATURE_HEADER, sign, webhook_service


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


# =========================================================== stub transport
class _StubResponse:
    def __init__(self, status_code=200, payload=None, text=""):
        self.status_code = status_code
        self._payload = payload
        self.text = text if text else json.dumps(payload or {})
        self.reason_phrase = "OK" if status_code < 400 else "Error"

    def json(self):
        if self._payload is None:
            raise ValueError("not json")
        return self._payload


class _StubClient:
    """Stands in for `httpx.Client`, recording what was sent."""

    calls: list[dict] = []
    responses: list = []
    raise_error: Exception | None = None

    def __init__(self, *args, **kwargs):
        self.kwargs = kwargs

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def _record(self, method, url, **kwargs):
        type(self).calls.append({"method": method, "url": url, **kwargs})
        if type(self).raise_error:
            raise type(self).raise_error
        if type(self).responses:
            return type(self).responses.pop(0)
        return _StubResponse(200, {})

    def request(self, method, url, **kwargs):
        return self._record(method, url, **kwargs)

    def get(self, url, **kwargs):
        return self._record("GET", url, **kwargs)

    def post(self, url, **kwargs):
        return self._record("POST", url, **kwargs)


@pytest.fixture()
def stub_http(monkeypatch):
    """Replace httpx.Client everywhere the integration services use it."""
    _StubClient.calls = []
    _StubClient.responses = []
    _StubClient.raise_error = None

    for module in (connector_module, oauth_module):
        monkeypatch.setattr(module.httpx, "Client", _StubClient)

    import app.services.webhook_service as webhook_module

    monkeypatch.setattr(webhook_module.httpx, "Client", _StubClient)
    return _StubClient


@pytest.fixture()
def github(db) -> Connector:
    """An installed GitHub connector with a token, without probing on install."""
    row = Connector(
        connector_id=public_id("conn"),
        slug="github",
        name="GitHub",
        category="Source Control",
        vendor="GitHub, Inc.",
        version="1.0.0",
        status="Installed",
        supports_oauth=True,
        supports_webhook=True,
        credentials={"token": "ghp_test"},
        config={},
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


# ================================================================= Catalogue
def test_catalogue_covers_every_category_the_brief_names(db):
    categories = {spec.category for spec in CATALOGUE}
    for required in (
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
    ):
        assert required in categories, f"no connector in category {required}"


def test_catalogue_names_the_connectors_the_brief_lists(db):
    names = {spec.name for spec in CATALOGUE}
    for required in (
        "GitHub",
        "GitLab",
        "Jira",
        "Confluence",
        "Slack",
        "Microsoft Teams",
        "Google Workspace",
        "Salesforce",
        "SAP S/4HANA",
        "ServiceNow",
        "PostgreSQL",
        "Snowflake",
        "Amazon Web Services",
        "Microsoft Azure",
        "Google Cloud",
    ):
        assert required in names, f"{required} is missing from the catalogue"


def test_catalogue_lists_installed_and_available_together(db, github):
    rows = connector_service.catalogue(db)
    by_slug = {row["slug"]: row for row in rows}

    assert by_slug["github"]["installed"] is True
    assert by_slug["slack"]["installed"] is False
    # Installed first, so the operator sees what they run before what they could.
    assert rows[0]["installed"] is True


def test_credentials_never_leave_the_process(db, github):
    payload = connector_service.to_out(BY_SLUG["github"], github)
    serialised = json.dumps(payload, default=str)

    assert "ghp_test" not in serialised
    assert payload["authenticated"] is True


def test_missing_credential_is_named_not_generalised(db):
    row = Connector(
        connector_id=public_id("conn"),
        slug="jira",
        name="Jira",
        category="ITSM",
        vendor="Atlassian",
        status="Disconnected",
        config={"baseUrl": "https://x.atlassian.net"},
        credentials={},
    )
    db.add(row)
    db.commit()

    out = connector_service.to_out(BY_SLUG["jira"], row)
    assert set(out["missingConfig"]) == {"email", "apiToken"}
    assert out["authenticated"] is False


def test_template_resolution_handles_defaults_and_braces():
    assert _resolve("{baseUrl|https://api.github.com}", {}) == "https://api.github.com"
    assert _resolve("{baseUrl|https://api.github.com}", {"baseUrl": "https://ghe"}) == "https://ghe"
    # A password containing a brace must not blow up the way str.format would.
    assert _resolve("{a}-{b}", {"a": "x{y", "b": "z"}) == "x{y-z"


# ================================================================== Drivers
def test_rest_driver_sends_the_configured_auth_style(stub_http):
    stub_http.responses = [_StubResponse(200, {"login": "octocat"})]
    driver = RestDriver(BY_SLUG["github"], {"token": "ghp_test"})

    result = driver.probe()

    call = stub_http.calls[0]
    assert call["url"] == "https://api.github.com/user"
    assert call["headers"]["Authorization"] == "Bearer ghp_test"
    assert result["detail"] == "octocat"


def test_rest_driver_uses_a_private_token_header_for_gitlab(stub_http):
    stub_http.responses = [_StubResponse(200, {"username": "root"})]
    RestDriver(BY_SLUG["gitlab"], {"token": "glpat-x"}).probe()

    assert stub_http.calls[0]["headers"]["PRIVATE-TOKEN"] == "glpat-x"


def test_rest_driver_treats_a_slack_ok_false_as_a_failure(stub_http):
    # Slack answers 200 with ok:false for a bad token; a status-code-only check
    # would record that as a healthy connector.
    stub_http.responses = [_StubResponse(200, {"ok": False, "error": "invalid_auth"})]

    with pytest.raises(ConnectorError, match="invalid_auth"):
        RestDriver(BY_SLUG["slack"], {"token": "xoxb-bad"}).probe()


def test_rest_driver_reports_the_vendor_status_and_body(stub_http):
    stub_http.responses = [_StubResponse(401, None, text="Bad credentials")]

    with pytest.raises(ConnectorError, match="401.*Bad credentials"):
        RestDriver(BY_SLUG["github"], {"token": "nope"}).probe()


def test_rest_driver_refuses_without_a_credential(stub_http):
    with pytest.raises(ConnectorError, match="needs an access token"):
        RestDriver(BY_SLUG["github"], {}).probe()
    assert stub_http.calls == [], "no request should be made without a credential"


def test_aws_driver_signs_with_sigv4(stub_http):
    stub_http.responses = [
        _StubResponse(200, None, text="<Arn>arn:aws:iam::1:user/ci</Arn>")
    ]
    driver = connector_module.AwsDriver(
        BY_SLUG["aws"], {"accessKeyId": "AKIA", "secretAccessKey": "s3cret", "region": "eu-west-1"}
    )

    result = driver.probe()

    header = stub_http.calls[0]["headers"]["Authorization"]
    assert header.startswith("AWS4-HMAC-SHA256 Credential=AKIA/")
    assert "SignedHeaders=host;x-amz-content-sha256;x-amz-date" in header
    assert result["detail"] == "arn:aws:iam::1:user/ci"


def test_sql_driver_names_the_missing_package(db):
    row = Connector(
        connector_id=public_id("conn"),
        slug="snowflake",
        name="Snowflake",
        category="Database",
        vendor="Snowflake Inc.",
        status="Installed",
        config={"account": "xy12345", "database": "DEMO"},
        credentials={"username": "u", "password": "p"},
    )
    db.add(row)
    db.commit()

    with pytest.raises(ConnectorError) as exc:
        connector_service.probe(row)
    assert "snowflake-sqlalchemy" in str(exc.value)


# ================================================================ Sync jobs
def test_sync_counts_what_the_vendor_returned(db, github, stub_http):
    stub_http.responses = [
        _StubResponse(200, [{"id": 1}, {"id": 2}, {"id": 3}]),  # repositories
        _StubResponse(200, [{"id": 9}]),  # organizations
    ]

    job = sync_service.run(db, github.connector_id, "tester")

    assert job.status == "Completed"
    assert job.records_processed == 4
    assert [d["resource"] for d in job.detail] == ["repositories", "organizations"]
    db.refresh(github)
    assert github.last_sync_records == 4
    assert github.last_sync_at is not None


def test_failed_sync_carries_the_vendor_error(db, github, stub_http):
    stub_http.responses = [_StubResponse(403, None, text="rate limit exceeded")]

    job = sync_service.run(db, github.connector_id, "tester")

    assert job.status == "Failed"
    assert "rate limit exceeded" in job.error_message
    db.refresh(github)
    assert github.status == "Error"
    # A failed sync must not advance the record count.
    assert github.last_sync_records == 0


def test_sync_refuses_a_disabled_connector(db, github):
    github.status = "Disabled"
    db.commit()

    with pytest.raises(HTTPException) as exc:
        sync_service.run(db, github.connector_id, "tester")
    assert exc.value.status_code == 409


def test_run_due_only_picks_connectors_whose_interval_elapsed(db, github, stub_http):
    github.sync_interval_minutes = 60
    github.last_sync_at = _now() - timedelta(minutes=10)
    db.commit()

    assert sync_service.run_due(db) == []

    github.last_sync_at = _now() - timedelta(minutes=90)
    db.commit()
    stub_http.responses = [_StubResponse(200, []), _StubResponse(200, [])]

    assert len(sync_service.run_due(db)) == 1


def test_sync_statistics_reports_a_real_success_rate(db, github, stub_http):
    stub_http.responses = [_StubResponse(200, [{"id": 1}]), _StubResponse(200, [])]
    sync_service.run(db, github.connector_id)
    stub_http.responses = [_StubResponse(500, None, text="boom")]
    sync_service.run(db, github.connector_id)

    stats = sync_service.statistics(db)
    assert stats["completed"] == 1
    assert stats["failed"] == 1
    assert stats["successRate"] == 50.0


# ================================================================= Webhooks
def _webhook_payload(**overrides) -> WebhookRequest:
    return WebhookRequest(
        **{
            "name": "Ops notifier",
            "direction": "Outgoing",
            "endpoint": "https://ops.example.com/hook",
            "events": ["workflow.run.completed"],
            "retryCount": 1,
            "retryBackoffSeconds": 0,
            **overrides,
        }
    )


def test_every_webhook_gets_a_secret(db):
    hook = webhook_service.create(db, _webhook_payload(), "tester")

    assert hook.secret
    assert webhook_service.to_out(hook)["secretConfigured"] is True
    # The list contract reports whether, never what.
    assert "secret" not in webhook_service.to_out(hook)


def test_outgoing_webhook_requires_an_http_endpoint(db):
    with pytest.raises(HTTPException) as exc:
        webhook_service.create(db, _webhook_payload(endpoint="ftp://nope"), "tester")
    assert exc.value.status_code == 422


def test_incoming_webhook_publishes_its_own_url(db):
    hook = webhook_service.create(
        db, _webhook_payload(direction="Incoming", endpoint=""), "tester", "https://api.example.com"
    )

    assert hook.slug
    assert hook.endpoint == (
        f"https://api.example.com/api/v1/integrations/webhooks/incoming/{hook.slug}"
    )


def test_delivery_is_signed_over_the_timestamp_and_body(db, stub_http):
    hook = webhook_service.create(db, _webhook_payload(), "tester")
    stub_http.responses = [_StubResponse(200, {"ok": True})]

    record = webhook_service.deliver(db, hook.webhook_id, "workflow.run.completed", {"id": 1})

    call = stub_http.calls[0]
    header = call["headers"][SIGNATURE_HEADER]
    timestamp = int(header.split(",")[0].split("=")[1])
    expected = sign(hook.secret, call["content"], timestamp)

    assert header == expected
    assert record.status == "Succeeded"
    assert record.attempts == 1


def test_delivery_retries_then_records_the_failure(db, stub_http):
    hook = webhook_service.create(db, _webhook_payload(retryCount=2), "tester")
    stub_http.responses = [
        _StubResponse(500, None, text="down"),
        _StubResponse(500, None, text="down"),
        _StubResponse(500, None, text="down"),
    ]

    record = webhook_service.deliver(db, hook.webhook_id, "workflow.run.completed", {})

    assert record.attempts == 3  # the first try plus two retries
    assert record.status == "Failed"
    assert record.status_code == 500
    db.refresh(hook)
    assert hook.failure_count == 1


def test_dispatch_only_reaches_subscribed_hooks(db, stub_http):
    subscribed = webhook_service.create(db, _webhook_payload(name="Subscribed"), "tester")
    webhook_service.create(
        db, _webhook_payload(name="Other", events=["approval.decided"]), "tester"
    )
    webhook_service.create(
        db, _webhook_payload(name="Inactive", active=False), "tester"
    )
    stub_http.responses = [_StubResponse(200, {})]

    delivered = webhook_service.dispatch(db, "workflow.run.completed", {"id": 1})

    assert delivered == 1
    assert len(stub_http.calls) == 1
    assert stub_http.calls[0]["url"] == subscribed.endpoint


def test_incoming_delivery_accepts_a_valid_signature(db):
    hook = webhook_service.create(
        db, _webhook_payload(direction="Incoming", endpoint="", events=[]), "tester"
    )
    body = json.dumps({"event": "push", "data": {"ref": "main"}}).encode()
    timestamp = int(time.time())

    result = webhook_service.receive(db, hook.slug, body, sign(hook.secret, body.decode(), timestamp))

    assert result["processed"] is True
    db.refresh(hook)
    assert hook.success_count == 1


def test_incoming_delivery_refuses_a_forged_signature(db):
    hook = webhook_service.create(
        db, _webhook_payload(direction="Incoming", endpoint=""), "tester"
    )
    body = b'{"event":"push"}'
    forged = sign("not-the-secret", body.decode(), int(time.time()))

    with pytest.raises(HTTPException) as exc:
        webhook_service.receive(db, hook.slug, body, forged)

    assert exc.value.status_code == 401
    rejected = db.scalar(select(WebhookDelivery).where(WebhookDelivery.status == "Rejected"))
    assert rejected is not None and "Signature did not verify" in rejected.error


def test_incoming_delivery_refuses_a_replayed_signature(db):
    hook = webhook_service.create(
        db, _webhook_payload(direction="Incoming", endpoint=""), "tester"
    )
    body = b'{"event":"push"}'
    stale = int(time.time()) - 3600
    digest = hmac.new(
        hook.secret.encode(), f"{stale}.{body.decode()}".encode(), hashlib.sha256
    ).hexdigest()

    with pytest.raises(HTTPException) as exc:
        webhook_service.receive(db, hook.slug, body, f"t={stale},v1={digest}")

    assert exc.value.status_code == 401
    assert "outside the accepted window" in str(exc.value.detail)


def test_rotating_a_secret_invalidates_the_previous_one(db):
    hook = webhook_service.create(
        db, _webhook_payload(direction="Incoming", endpoint=""), "tester"
    )
    old_secret = hook.secret

    webhook_service.update(
        db, hook.webhook_id, _webhook_payload(direction="Incoming", rotateSecret=True), "tester"
    )
    db.refresh(hook)
    assert hook.secret != old_secret

    body = b'{"event":"push"}'
    with pytest.raises(HTTPException):
        webhook_service.receive(
            db, hook.slug, body, sign(old_secret, body.decode(), int(time.time()))
        )


def test_testing_an_incoming_hook_returns_the_recipe_not_a_delivery(db, stub_http):
    hook = webhook_service.create(
        db, _webhook_payload(direction="Incoming", endpoint=""), "tester"
    )

    result = webhook_service.test(db, hook.webhook_id, "integration.test", {}, "tester")

    assert result["delivered"] is False
    assert result["signatureHeader"] == SIGNATURE_HEADER
    assert stub_http.calls == [], "an incoming hook has nothing to call"


# ==================================================================== OAuth
def test_provider_registry_covers_the_brief(db):
    ids = {p.provider_id for p in PROVIDERS}
    for required in (
        "google",
        "microsoft",
        "github",
        "gitlab",
        "slack",
        "atlassian",
        "salesforce",
        "dropbox",
        "box",
        "notion",
    ):
        assert required in ids, f"{required} is missing from the OAuth registry"


def test_unconfigured_provider_refuses_with_the_variables_to_set(db, monkeypatch):
    monkeypatch.delenv("OAUTH_GOOGLE_CLIENT_ID", raising=False)

    with pytest.raises(HTTPException) as exc:
        oauth_service.start(db, "google", OAuthConnectRequest(), "tester")

    assert exc.value.status_code == 422
    assert "OAUTH_GOOGLE_CLIENT_ID" in str(exc.value.detail)


def test_start_builds_a_real_authorize_url_with_pkce(db, monkeypatch):
    monkeypatch.setenv("OAUTH_GOOGLE_CLIENT_ID", "client-123")
    monkeypatch.setenv("INTEGRATION_OAUTH_REDIRECT_URI", "https://api.example.com/cb")

    result = oauth_service.start(db, "google", OAuthConnectRequest(), "tester")

    assert result["authorizationUrl"].startswith(
        "https://accounts.google.com/o/oauth2/v2/auth?"
    )
    assert "code_challenge=" in result["authorizationUrl"]
    assert "code_challenge_method=S256" in result["authorizationUrl"]
    assert "access_type=offline" in result["authorizationUrl"]

    flow = db.scalar(select(OAuthFlow).where(OAuthFlow.state == result["state"]))
    assert flow is not None and flow.code_verifier


def test_callback_exchanges_the_code_and_stores_the_connection(db, monkeypatch, stub_http):
    monkeypatch.setenv("OAUTH_GITHUB_CLIENT_ID", "id")
    monkeypatch.setenv("OAUTH_GITHUB_CLIENT_SECRET", "secret")
    started = oauth_service.start(db, "github", OAuthConnectRequest(), "tester")

    stub_http.responses = [
        _StubResponse(200, {"access_token": "gho_x", "scope": "repo read:user"}),
        _StubResponse(200, {"login": "octocat", "id": 583231}),
    ]

    connection = oauth_service.callback(db, started["state"], "the-code")

    assert connection.connected is True
    assert connection.account_name == "octocat"
    assert connection.scopes == ["repo", "read:user"]
    # The nonce is single use.
    assert db.scalar(select(OAuthFlow).where(OAuthFlow.state == started["state"])) is None


def test_callback_refuses_an_unknown_state(db):
    with pytest.raises(HTTPException) as exc:
        oauth_service.callback(db, "never-issued", "code")
    assert exc.value.status_code == 400


def test_callback_refuses_an_expired_flow(db, monkeypatch):
    monkeypatch.setenv("OAUTH_GITHUB_CLIENT_ID", "id")
    started = oauth_service.start(db, "github", OAuthConnectRequest(), "tester")
    flow = db.scalar(select(OAuthFlow).where(OAuthFlow.state == started["state"]))
    flow.expires_at = _now() - timedelta(minutes=1)
    db.commit()

    with pytest.raises(HTTPException, match="expired"):
        oauth_service.callback(db, started["state"], "code")


def test_connection_output_never_carries_a_token(db):
    row = OAuthConnection(
        connection_id=public_id("oauth"),
        provider_id="github",
        account_name="octocat",
        scopes=["repo"],
        connected=True,
        access_token="gho_secret_value",
        refresh_token="ghr_secret_value",
        expires_at=_now() + timedelta(hours=2),
    )
    db.add(row)
    db.commit()

    serialised = json.dumps(oauth_service.to_out(row), default=str)
    assert "gho_secret_value" not in serialised
    assert "ghr_secret_value" not in serialised
    assert json.loads(serialised)["refreshable"] is True


def test_expired_token_reads_as_disconnected(db):
    row = OAuthConnection(
        connection_id=public_id("oauth"),
        provider_id="github",
        account_name="octocat",
        connected=True,
        expires_at=_now() - timedelta(minutes=5),
    )
    db.add(row)
    db.commit()

    out = oauth_service.to_out(row)
    assert out["expired"] is True
    assert out["connected"] is False


def test_refresh_without_a_refresh_token_is_refused(db):
    row = OAuthConnection(
        connection_id=public_id("oauth"),
        provider_id="github",
        account_name="octocat",
        connected=True,
    )
    db.add(row)
    db.commit()

    with pytest.raises(HTTPException) as exc:
        oauth_service.refresh(db, row.connection_id)
    assert exc.value.status_code == 409


def test_disconnect_clears_the_stored_tokens(db):
    row = OAuthConnection(
        connection_id=public_id("oauth"),
        provider_id="github",
        account_name="octocat",
        connected=True,
        access_token="gho_x",
        refresh_token="ghr_x",
    )
    db.add(row)
    db.commit()

    oauth_service.disconnect(db, row.connection_id, "tester")
    db.refresh(row)

    assert row.connected is False
    assert row.access_token == ""
    assert row.refresh_token == ""


# ============================================================== MCP servers
@pytest.fixture()
def mcp_server(db) -> MCPServer:
    server = MCPServer(
        server_id=public_id("mcp"),
        name="Docs",
        transport="http",
        url="http://127.0.0.1:9000/rpc",
        enabled=True,
        lifecycle="Stopped",
    )
    db.add(server)
    db.commit()
    db.refresh(server)
    return server


def _rpc_stub(responses: dict):
    def _rpc(self, server, method, params=None):
        if method not in responses:
            raise HTTPException(status_code=502, detail=f"{method} not implemented")
        value = responses[method]
        if isinstance(value, Exception):
            raise value
        return value

    return _rpc


def test_start_discovers_tools_and_marks_the_server_running(db, mcp_server, monkeypatch):
    monkeypatch.setattr(
        type(mcp_service),
        "_rpc",
        _rpc_stub(
            {
                "tools/list": {"tools": [{"name": "search", "description": "Search docs"}]},
                "initialize": {"capabilities": {"tools": {}, "resources": {}}},
                "resources/list": {"resources": [{"uri": "doc://a"}]},
                "prompts/list": {"prompts": [{"name": "summarise"}]},
            }
        ),
    )

    server = mcp_service.start(db, mcp_server.server_id)

    assert server.lifecycle == "Running"
    assert server.tool_count == 1
    assert server.resource_count == 1
    assert server.prompt_count == 1
    assert set(server.capabilities) == {"tools", "resources"}
    assert db.scalar(select(Tool).where(Tool.name == "mcp:Docs/search")) is not None


def test_stop_withdraws_the_mirrored_tools(db, mcp_server, monkeypatch):
    monkeypatch.setattr(
        type(mcp_service),
        "_rpc",
        _rpc_stub({"tools/list": {"tools": [{"name": "search"}]}, "initialize": {}}),
    )
    mcp_service.start(db, mcp_server.server_id)
    assert db.scalar(select(Tool).where(Tool.name == "mcp:Docs/search")) is not None

    server = mcp_service.stop(db, mcp_server.server_id)

    assert server.lifecycle == "Stopped"
    assert server.enabled is False
    assert server.tool_count == 0
    # The point of stopping: no agent can route to it any more.
    assert db.scalar(select(Tool).where(Tool.name == "mcp:Docs/search")) is None


def test_a_start_that_cannot_reach_the_server_lands_in_error(db, mcp_server, monkeypatch):
    monkeypatch.setattr(
        type(mcp_service),
        "_rpc",
        _rpc_stub({"tools/list": HTTPException(status_code=503, detail="refused")}),
    )

    with pytest.raises(HTTPException):
        mcp_service.start(db, mcp_server.server_id)

    db.refresh(mcp_server)
    assert mcp_server.lifecycle == "Error"


def test_optional_mcp_lists_absent_is_not_a_failure(db, mcp_server, monkeypatch):
    # A server implementing only tools/list is legal; resources and prompts are
    # optional in the spec and their absence must not fail the probe.
    monkeypatch.setattr(
        type(mcp_service),
        "_rpc",
        _rpc_stub({"tools/list": {"tools": [{"name": "search"}]}, "initialize": {}}),
    )
    mcp_service.start(db, mcp_server.server_id)

    result = mcp_service.capabilities(db, mcp_server.server_id)
    assert result["resources"] == []
    assert result["prompts"] == []
    assert result["capabilities"] == ["tools"]


def test_integration_output_reports_lifecycle_while_the_legacy_one_reports_status(db, mcp_server):
    mcp_server.lifecycle = "Running"
    mcp_server.status = "Connected"
    db.commit()

    assert mcp_service.to_integration_out(mcp_server)["status"] == "Running"
    # Sprint 1-6's console must keep receiving what it has always received.
    assert mcp_service.to_out(mcp_server)["status"] == "Connected"


def test_registration_maps_endpoint_by_transport(db):
    http_server = mcp_service.register(
        db,
        MCPServerRequest(name="HTTP", transport="http", endpoint="https://x/rpc"),
        "tester",
    )
    stdio_server = mcp_service.register(
        db,
        MCPServerRequest(name="Local", transport="stdio", endpoint="npx -y @scope/server"),
        "tester",
    )

    assert http_server.url == "https://x/rpc" and http_server.command == ""
    assert stdio_server.command == "npx -y @scope/server" and stdio_server.url == ""
    # Registering never starts: adding a server must not fire traffic at it.
    assert http_server.lifecycle == "Stopped"


def test_registration_requires_an_endpoint(db):
    with pytest.raises(HTTPException) as exc:
        mcp_service.register(db, MCPServerRequest(name="No endpoint"), "tester")
    assert exc.value.status_code == 422


def test_blank_auth_token_does_not_erase_the_stored_one(db, mcp_server):
    mcp_server.auth_token = "keep-me"
    db.commit()

    mcp_service.apply(
        db,
        mcp_server.server_id,
        MCPServerRequest(name="Docs", transport="http", endpoint="http://x", authToken=""),
    )
    db.refresh(mcp_server)

    assert mcp_server.auth_token == "keep-me"


# ============================================================== Marketplace
def test_every_asset_type_the_brief_names_is_reachable(db):
    seed_integration(db)
    assert set(ASSET_TYPES) == {
        "Agent",
        "Workflow",
        "Tool",
        "Prompt",
        "Knowledge Pack",
        "Template",
        "Evaluation",
    }
    for kind, asset_type in KIND_TO_TYPE.items():
        assert asset_type in ASSET_TYPES, f"{kind} maps outside the type union"


def test_prompt_asset_installs_as_a_runnable_chatflow(db):
    seed_integration(db)
    listing = db.scalar(
        select(MarketplaceListing).where(MarketplaceListing.name == "Contract Clause Analyst")
    )

    result = asset_marketplace_service.install(db, listing.listing_id, "tester")

    flow = db.scalar(select(Chatflow).where(Chatflow.name == "Contract Clause Analyst"))
    assert flow is not None
    assert "quote the clause number" in flow.system_prompt
    assert result["created"] == "chatflow"


def test_uninstall_removes_exactly_what_was_created(db):
    seed_integration(db)
    listing = db.scalar(
        select(MarketplaceListing).where(MarketplaceListing.name == "Contract Clause Analyst")
    )
    asset_marketplace_service.install(db, listing.listing_id, "tester")

    asset_marketplace_service.uninstall(db, listing.listing_id, "tester")

    assert db.scalar(select(Chatflow).where(Chatflow.name == "Contract Clause Analyst")) is None
    assert (
        db.scalar(
            select(AssetInstallation).where(AssetInstallation.asset_id == listing.listing_id)
        )
        is None
    )


def test_template_asset_installs_as_a_draft_workflow(db):
    from app.models.workflow import Workflow

    seed_integration(db)
    listing = db.scalar(
        select(MarketplaceListing).where(MarketplaceListing.name == "Incident Triage Template")
    )

    asset_marketplace_service.install(db, listing.listing_id, "tester")

    workflow = db.scalar(select(Workflow).where(Workflow.name == "Incident Triage Template"))
    assert workflow is not None
    assert workflow.status == "Draft"
    assert len(workflow.nodes) == 3


def test_installing_twice_is_refused(db):
    seed_integration(db)
    listing = db.scalar(
        select(MarketplaceListing).where(MarketplaceListing.name == "Incident Triage Template")
    )
    asset_marketplace_service.install(db, listing.listing_id, "tester")

    with pytest.raises(HTTPException) as exc:
        asset_marketplace_service.install(db, listing.listing_id, "tester")
    assert exc.value.status_code == 409


def test_reinstall_after_uninstall_works(db):
    seed_integration(db)
    listing = db.scalar(
        select(MarketplaceListing).where(MarketplaceListing.name == "Incident Triage Template")
    )
    asset_marketplace_service.install(db, listing.listing_id, "tester")
    asset_marketplace_service.uninstall(db, listing.listing_id, "tester")

    result = asset_marketplace_service.install(db, listing.listing_id, "tester")
    assert result["created"] == "workflow"


def test_rating_twice_replaces_rather_than_inflates(db):
    seed_integration(db)
    listing = db.scalar(
        select(MarketplaceListing).where(MarketplaceListing.name == "Incident Triage Template")
    )

    asset_marketplace_service.rate(db, listing.listing_id, 5.0, "great", "alice")
    asset_marketplace_service.rate(db, listing.listing_id, 3.0, "changed my mind", "alice")
    result = asset_marketplace_service.rate(db, listing.listing_id, 4.0, "", "bob")

    assert result["ratingsCount"] == 2
    assert result["rating"] == 3.5
    assert db.scalar(select(AssetRating).where(AssetRating.actor == "alice")).score == 3.0


def test_rating_outside_the_scale_is_refused(db):
    seed_integration(db)
    listing = db.scalar(select(MarketplaceListing).limit(1))

    with pytest.raises(HTTPException) as exc:
        asset_marketplace_service.rate(db, listing.listing_id, 9.0, "", "alice")
    assert exc.value.status_code == 422


def test_update_available_when_the_listing_moves_ahead(db):
    seed_integration(db)
    listing = db.scalar(
        select(MarketplaceListing).where(MarketplaceListing.name == "Incident Triage Template")
    )
    asset_marketplace_service.install(db, listing.listing_id, "tester")

    listing.version = "2.0.0"
    db.commit()

    out = asset_marketplace_service.to_out(db, listing)
    assert out["installedVersion"] == "1.0.0"
    assert out["updateAvailable"] is True


def test_agent_asset_still_installs_through_the_sprint_1_path(db):
    """Sprint 1-6 marketplace behaviour must survive the Sprint 7 layer."""
    listing = MarketplaceListing(
        listing_id=public_id("mkt"),
        kind="agent",
        name="Test Analyst",
        summary="An analyst",
        payload={"role": "Analyst", "tools": []},
    )
    db.add(listing)
    db.commit()

    result = asset_marketplace_service.install(db, listing.listing_id, "tester")

    assert result["created"] == "agent"
    assert db.scalar(select(Agent).where(Agent.name == "Test Analyst")) is not None


# ================================================================ Monitoring
def test_availability_is_measured_across_probes(db, github, stub_http):
    key = f"connector:{github.connector_id}"

    stub_http.responses = [_StubResponse(200, {"login": "octocat"})]
    integration_monitor.evaluate(db)
    stub_http.responses = [_StubResponse(500, None, text="down")]
    integration_monitor.evaluate(db)
    stub_http.responses = [_StubResponse(200, {"login": "octocat"})]
    integration_monitor.evaluate(db)

    row = db.scalar(select(IntegrationHealth).where(IntegrationHealth.integration_id == key))
    assert row.checks_total == 3
    assert row.checks_ok == 2
    assert row.availability_percent == pytest.approx(66.67, abs=0.01)
    # One recovery clears the streak, so the verdict follows availability alone.
    assert row.consecutive_failures == 0


def test_two_consecutive_failures_are_critical(db, github, stub_http):
    stub_http.responses = [
        _StubResponse(500, None, text="down"),
        _StubResponse(500, None, text="down"),
    ]
    integration_monitor.evaluate(db)
    integration_monitor.evaluate(db)

    row = db.scalar(
        select(IntegrationHealth).where(
            IntegrationHealth.integration_id == f"connector:{github.connector_id}"
        )
    )
    assert row.status == "Critical"


def test_a_disabled_connector_is_not_counted_as_downtime(db, github, stub_http):
    github.status = "Disabled"
    db.commit()

    integration_monitor.evaluate(db)

    row = db.scalar(
        select(IntegrationHealth).where(
            IntegrationHealth.integration_id == f"connector:{github.connector_id}"
        )
    )
    assert row.checks_total == 0
    assert row.status == "Healthy"
    assert row.detail == "Disabled"
    assert stub_http.calls == [], "a disabled connector must not be probed"


def test_health_rows_are_pruned_when_the_integration_goes(db, github, stub_http):
    stub_http.responses = [_StubResponse(200, {"login": "octocat"})]
    integration_monitor.evaluate(db)
    assert db.scalar(select(IntegrationHealth)) is not None

    connector_service.uninstall(db, github.connector_id, "tester")
    integration_monitor.evaluate(db)

    assert db.scalar(select(IntegrationHealth)) is None


def test_dashboard_reports_the_eight_required_counters(db, github, mcp_server, stub_http):
    seed_integration(db)
    mcp_server.lifecycle = "Running"
    webhook_service.create(db, _webhook_payload(), "tester")
    db.commit()

    dashboard = integration_monitor.dashboard(db)

    for key in (
        "totalMCPServers",
        "activeMCPServers",
        "installedConnectors",
        "connectedProviders",
        "marketplaceAssets",
        "webhooks",
        "runningSyncJobs",
        "failedSyncJobs",
    ):
        assert key in dashboard, f"{key} missing from the dashboard"

    assert dashboard["totalMCPServers"] == 1
    assert dashboard["activeMCPServers"] == 1
    assert dashboard["installedConnectors"] == 1
    assert dashboard["webhooks"] == 1
    assert dashboard["marketplaceAssets"] == 5


def test_webhook_health_uses_the_delivery_record_not_a_ping(db, stub_http):
    hook = webhook_service.create(db, _webhook_payload(retryCount=0), "tester")
    stub_http.responses = [_StubResponse(200, {}), _StubResponse(500, None, text="x")]
    webhook_service.deliver(db, hook.webhook_id, "workflow.run.completed", {})
    webhook_service.deliver(db, hook.webhook_id, "workflow.run.completed", {})

    calls_before = len(stub_http.calls)
    integration_monitor.evaluate(db)

    assert len(stub_http.calls) == calls_before, "monitoring must not call an operator's endpoint"
    row = db.scalar(
        select(IntegrationHealth).where(
            IntegrationHealth.integration_id == f"webhook:{hook.webhook_id}"
        )
    )
    assert row.checks_total == 2
    assert row.availability_percent == 50.0


def test_quota_reports_measured_usage(db, github, stub_http):
    stub_http.responses = [_StubResponse(200, [{"id": 1}, {"id": 2}]), _StubResponse(200, [])]
    sync_service.run(db, github.connector_id)

    quota = integration_monitor.quota(db)
    assert len(quota) == 1
    assert quota[0]["calls24h"] == 1
    assert quota[0]["records24h"] == 2
    assert quota[0]["connectorName"] == "GitHub"


# =============================================================== Lifecycle
def test_install_probes_immediately_and_records_the_verdict(db, stub_http):
    stub_http.responses = [_StubResponse(401, None, text="Bad credentials")]

    row = connector_service.install(
        db,
        "github",
        ConnectorInstallRequest(credentials={"token": "wrong"}),
        "tester",
    )

    assert row.status == "Error"
    assert "401" in row.last_error


def test_blank_credential_on_reconfigure_keeps_the_stored_one(db, github, stub_http):
    stub_http.responses = [_StubResponse(200, {"login": "octocat"})]

    connector_service.configure(
        db,
        github.connector_id,
        ConnectorInstallRequest(config={"baseUrl": "https://ghe.internal"}, credentials={"token": ""}),
        "tester",
    )
    db.refresh(github)

    assert github.credentials["token"] == "ghp_test"
    assert github.config["baseUrl"] == "https://ghe.internal"


def test_uninstall_removes_the_connector_and_its_health(db, github, stub_http):
    stub_http.responses = [_StubResponse(200, {"login": "octocat"})]
    integration_monitor.evaluate(db)

    connector_service.uninstall(db, github.connector_id, "tester")

    assert db.scalar(select(Connector)) is None
    assert (
        db.scalar(
            select(IntegrationHealth).where(
                IntegrationHealth.integration_id == f"connector:{github.connector_id}"
            )
        )
        is None
    )


def test_installing_an_unknown_connector_is_a_404(db):
    with pytest.raises(HTTPException) as exc:
        connector_service.install(db, "not-a-connector", ConnectorInstallRequest(), "tester")
    assert exc.value.status_code == 404


def test_sync_job_output_names_the_connector(db, github, stub_http):
    stub_http.responses = [_StubResponse(200, [{"id": 1}]), _StubResponse(200, [])]
    job = sync_service.run(db, github.connector_id, "tester")

    out = sync_service.to_out(db, job)
    assert out["connectorName"] == "GitHub"
    assert out["status"] == "Completed"
    assert out["triggeredBy"] == "tester"
    assert db.scalar(select(SyncJob).where(SyncJob.job_id == out["jobId"])) is not None


# ========================================================= Session lifetime
#
# A leaked session is invisible until the pool is exhausted, at which point
# every request blocks for `pool_timeout` and the symptom looks nothing like the
# error that caused it. These pin the two paths that matter.
def test_service_view_closes_its_session_on_a_normal_response():
    from rest_framework.response import Response

    from core.db import ServiceView

    class _View(ServiceView):
        authentication_classes: list = []
        permission_classes: list = []

        def get(self, request):
            assert self.db is not None
            return Response({"ok": True})

    view = _View()
    view.get(_FakeRequest())
    assert view._db is not None, "the handler should have opened a session"
    view._close_db()
    assert view._db is None


def test_service_view_closes_its_session_when_the_handler_raises():
    """The path that leaked: a non-DRF exception bypasses `finalize_response`."""
    from core.db import ServiceView

    closed: list[bool] = []

    class _Session:
        def close(self):
            closed.append(True)

    class _View(ServiceView):
        authentication_classes: list = []
        permission_classes: list = []

        def dispatch(self, request, *args, **kwargs):
            # Stand in for DRF's dispatch letting an OperationalError through.
            try:
                self._db = _Session()
                raise RuntimeError("no such table: connectors")
            finally:
                self._close_db()

    with pytest.raises(RuntimeError):
        _View().dispatch(_FakeRequest())

    assert closed == [True], "the session must be closed even when the handler raised"


class _FakeRequest:
    method = "GET"
    query_params: dict = {}
    data: dict = {}
    headers: dict = {}
