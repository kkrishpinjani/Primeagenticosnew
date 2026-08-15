"""MCP integration: JSON-RPC client, discovery and tool mirroring.

The client is exercised against a stubbed HTTP transport rather than a live
server, so the tests assert our protocol handling — request shape, error
handling, content flattening — without needing an MCP server running.
"""

import json
from types import SimpleNamespace

import httpx
import pytest
from app.core.errors import HTTPException

from app.models.agent import Tool
from app.services import mcp_service as mcp_module
from app.services.mcp_service import TOOL_PREFIX, mcp_service


def _payload(**kwargs):
    return SimpleNamespace(
        name=kwargs.pop("name", "Local tools"),
        description=kwargs.pop("description", ""),
        transport=kwargs.pop("transport", "http"),
        url=kwargs.pop("url", "http://127.0.0.1:9999/rpc"),
        command=kwargs.pop("command", ""),
        authToken=kwargs.pop("authToken", ""),
        enabled=kwargs.pop("enabled", True),
    )


class _StubClient:
    """Stands in for httpx.Client, capturing the request and replying."""

    sent: list[dict] = []

    def __init__(self, responder):
        self._responder = responder

    def __call__(self, *args, **kwargs):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def post(self, url, json=None, headers=None):  # noqa: A002 - httpx's own name
        type(self).sent.append({"url": url, "body": json, "headers": headers or {}})
        return self._responder(json)


def _install(monkeypatch, responder):
    _StubClient.sent = []
    monkeypatch.setattr(mcp_module.httpx, "Client", _StubClient(responder))


def _ok(result: dict) -> httpx.Response:
    return httpx.Response(200, json={"jsonrpc": "2.0", "id": "1", "result": result})


@pytest.fixture()
def server(db):
    return mcp_service.create(db, _payload(), created_by="tester")


class TestProtocol:
    def test_sends_a_valid_jsonrpc_request(self, db, server, monkeypatch):
        _install(monkeypatch, lambda body: _ok({"tools": []}))
        mcp_service.discover(db, server.server_id)

        sent = _StubClient.sent[0]["body"]
        assert sent["jsonrpc"] == "2.0"
        assert sent["method"] == "tools/list"
        assert "id" in sent

    def test_attaches_a_bearer_token_when_configured(self, db, monkeypatch):
        secured = mcp_service.create(db, _payload(name="Secure", authToken="s3cret"))
        _install(monkeypatch, lambda body: _ok({"tools": []}))
        mcp_service.discover(db, secured.server_id)

        assert _StubClient.sent[0]["headers"]["Authorization"] == "Bearer s3cret"

    def test_jsonrpc_error_is_surfaced_not_swallowed(self, db, server, monkeypatch):
        """A JSON-RPC error arrives as HTTP 200 and must still fail loudly."""
        _install(
            monkeypatch,
            lambda body: httpx.Response(
                200,
                json={"jsonrpc": "2.0", "id": "1",
                      "error": {"code": -32601, "message": "Method not found"}},
            ),
        )

        with pytest.raises(HTTPException) as exc:
            mcp_service.discover(db, server.server_id)
        assert exc.value.status_code == 502
        assert "Method not found" in str(exc.value.detail)

    def test_unreachable_server_is_503(self, db, server, monkeypatch):
        def boom(body):
            raise httpx.ConnectError("connection refused")

        _install(monkeypatch, boom)

        with pytest.raises(HTTPException) as exc:
            mcp_service.discover(db, server.server_id)
        assert exc.value.status_code == 503

    def test_http_error_is_502(self, db, server, monkeypatch):
        _install(monkeypatch, lambda body: httpx.Response(500, text="boom"))

        with pytest.raises(HTTPException) as exc:
            mcp_service.discover(db, server.server_id)
        assert exc.value.status_code == 502

    def test_stdio_transport_is_refused(self, db):
        local = mcp_service.create(db, _payload(name="Local", transport="stdio", url=""))
        with pytest.raises(HTTPException) as exc:
            mcp_service.discover(db, local.server_id)
        assert exc.value.status_code == 501

    def test_missing_url_is_rejected(self, db):
        blank = mcp_service.create(db, _payload(name="Blank", url=""))
        with pytest.raises(HTTPException) as exc:
            mcp_service.discover(db, blank.server_id)
        assert exc.value.status_code == 422


class TestDiscovery:
    TOOLS = {
        "tools": [
            {"name": "search", "description": "Search the web"},
            {"name": "fetch", "description": "Fetch a URL"},
        ]
    }

    def test_mirrors_tools_into_the_catalogue(self, db, server, monkeypatch):
        _install(monkeypatch, lambda body: _ok(self.TOOLS))
        result = mcp_service.discover(db, server.server_id)

        assert len(result["tools"]) == 2
        mirrored = db.query(Tool).filter(Tool.name.startswith(TOOL_PREFIX)).all()
        assert {t.name for t in mirrored} == {
            f"{TOOL_PREFIX}{server.name}/search",
            f"{TOOL_PREFIX}{server.name}/fetch",
        }
        assert all(t.category == "MCP" for t in mirrored)

    def test_marks_the_server_connected(self, db, server, monkeypatch):
        _install(monkeypatch, lambda body: _ok(self.TOOLS))
        mcp_service.discover(db, server.server_id)

        db.refresh(server)
        assert server.status == "Connected"
        assert server.tool_count == 2
        assert server.last_seen_at is not None

    def test_rediscovery_removes_tools_dropped_upstream(self, db, server, monkeypatch):
        _install(monkeypatch, lambda body: _ok(self.TOOLS))
        mcp_service.discover(db, server.server_id)

        # The server now offers only one tool.
        _install(monkeypatch, lambda body: _ok({"tools": [{"name": "search"}]}))
        mcp_service.discover(db, server.server_id)

        mirrored = db.query(Tool).filter(Tool.name.startswith(TOOL_PREFIX)).all()
        assert len(mirrored) == 1

    def test_failure_records_the_error_on_the_server(self, db, server, monkeypatch):
        _install(monkeypatch, lambda body: httpx.Response(500, text="down"))

        with pytest.raises(HTTPException):
            mcp_service.discover(db, server.server_id)

        db.refresh(server)
        assert server.status == "Error"
        assert server.last_error

    def test_malformed_tool_list_is_rejected(self, db, server, monkeypatch):
        _install(monkeypatch, lambda body: _ok({"tools": "not-a-list"}))

        with pytest.raises(HTTPException) as exc:
            mcp_service.discover(db, server.server_id)
        assert exc.value.status_code == 502


class TestInvocation:
    def test_flattens_the_content_envelope_to_text(self, db, server, monkeypatch):
        _install(
            monkeypatch,
            lambda body: _ok({"content": [{"type": "text", "text": "42"}]}),
        )
        result = mcp_service.call_tool(db, server.server_id, "search", {"q": "x"})

        assert result["success"] is True
        assert result["output"] == "42"
        assert result["durationMs"] >= 1

    def test_passes_arguments_through(self, db, server, monkeypatch):
        _install(monkeypatch, lambda body: _ok({"content": []}))
        mcp_service.call_tool(db, server.server_id, "search", {"q": "contracts"})

        params = _StubClient.sent[0]["body"]["params"]
        assert params == {"name": "search", "arguments": {"q": "contracts"}}

    def test_is_error_flag_is_respected(self, db, server, monkeypatch):
        _install(
            monkeypatch,
            lambda body: _ok({"isError": True, "content": [{"type": "text", "text": "nope"}]}),
        )
        result = mcp_service.call_tool(db, server.server_id, "search")
        assert result["success"] is False

    def test_disabled_server_refuses_calls(self, db, monkeypatch):
        off = mcp_service.create(db, _payload(name="Off", enabled=False))
        with pytest.raises(HTTPException) as exc:
            mcp_service.call_tool(db, off.server_id, "search")
        assert exc.value.status_code == 409


class TestLifecycle:
    def test_token_is_never_returned(self, db):
        secured = mcp_service.create(db, _payload(name="Secure", authToken="s3cret"))
        out = mcp_service.to_out(secured)

        assert out["hasAuthToken"] is True
        assert "authToken" not in out
        assert "s3cret" not in json.dumps(out, default=str)

    def test_blank_token_on_update_keeps_the_existing_secret(self, db):
        secured = mcp_service.create(db, _payload(name="Secure", authToken="s3cret"))
        mcp_service.update(db, secured.server_id, _payload(name="Renamed", authToken=""))

        db.refresh(secured)
        assert secured.auth_token == "s3cret"
        assert secured.name == "Renamed"

    def test_deleting_a_server_removes_its_mirrored_tools(self, db, server, monkeypatch):
        _install(monkeypatch, lambda body: _ok({"tools": [{"name": "search"}]}))
        mcp_service.discover(db, server.server_id)

        mcp_service.delete(db, server.server_id)

        assert db.query(Tool).filter(Tool.name.startswith(TOOL_PREFIX)).count() == 0

    def test_unknown_server_is_404(self, db):
        with pytest.raises(HTTPException) as exc:
            mcp_service.get(db, "mcp_missing")
        assert exc.value.status_code == 404

    def test_health_probe_reports_latency(self, db, server, monkeypatch):
        _install(monkeypatch, lambda body: _ok({"tools": []}))
        health = mcp_service.health(db, server.server_id)

        assert health["available"] is True
        assert "latencyMs" in health
