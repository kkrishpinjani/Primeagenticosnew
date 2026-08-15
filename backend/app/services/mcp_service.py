"""Model Context Protocol (MCP) integration.

MCP is JSON-RPC 2.0. This client speaks the two calls that matter for borrowing
capability from another process:

    tools/list   discover what a server offers
    tools/call   invoke one of those tools

Discovered tools are mirrored into the ordinary `tools` catalogue with a
`mcp:<server>/<tool>` name, so an agent invokes them through exactly the same
path as a built-in tool. The MCP hop is a transport detail, not a parallel tool
system â€” which means the marketplace, agent bindings and workflow tool nodes all
work with MCP tools for free.

Only the `http` transport is implemented. `stdio` is modelled because the spec
lists it, but spawning arbitrary local processes on behalf of an API caller is a
remote-code-execution vector, so it is refused rather than half-built.
"""

import logging
import time
from datetime import UTC, datetime

import httpx
from app.core.errors import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Tool, public_id
from app.models.platform import MCPServer
from app.services.event_bus import event_bus

log = logging.getLogger(__name__)

# MCP servers are usually local or on a trusted network; a slow one should
# surface rather than hang the request that triggered discovery.
TIMEOUT_SECONDS = 20.0

# Prefix that marks a catalogue entry as living on an MCP server.
TOOL_PREFIX = "mcp:"


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class MCPService:
    # --------------------------------------------------------------- JSON-RPC
    def _rpc(self, server: MCPServer, method: str, params: dict | None = None) -> dict:
        """One JSON-RPC call. Raises HTTPException on any transport failure."""
        if server.transport != "http":
            raise HTTPException(
                status_code=status.HTTP_501_NOT_IMPLEMENTED,
                detail=(
                    f"Transport '{server.transport}' is not supported. Only 'http' "
                    "servers can be reached; a stdio server would require spawning "
                    "a local process on request, which is not enabled."
                ),
            )

        if not server.url:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"MCP server '{server.name}' has no URL configured.",
            )

        headers = {"Content-Type": "application/json"}
        if server.auth_token:
            headers["Authorization"] = f"Bearer {server.auth_token}"

        body = {
            "jsonrpc": "2.0",
            "id": public_id("rpc"),
            "method": method,
            "params": params or {},
        }

        try:
            with httpx.Client(timeout=TIMEOUT_SECONDS) as client:
                response = client.post(server.url, json=body, headers=headers)
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Could not reach MCP server '{server.name}': {exc}",
            ) from exc

        if response.status_code >= 400:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=(
                    f"MCP server '{server.name}' returned "
                    f"{response.status_code}: {response.text[:200]}"
                ),
            )

        try:
            payload = response.json()
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"MCP server '{server.name}' returned a non-JSON response.",
            ) from exc

        # A JSON-RPC error is a valid HTTP 200, so it must be checked explicitly.
        if "error" in payload:
            err = payload["error"]
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"MCP error from '{server.name}': {err.get('message', err)}",
            )

        return payload.get("result", {})

    # ----------------------------------------------------------------- CRUD
    def list_servers(self, db: Session) -> list[MCPServer]:
        return list(db.scalars(select(MCPServer).order_by(MCPServer.created_at.desc())))

    def get(self, db: Session, server_id: str) -> MCPServer:
        server = db.scalar(select(MCPServer).where(MCPServer.server_id == server_id))
        if not server:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"MCP server '{server_id}' was not found",
            )
        return server

    def create(self, db: Session, payload, created_by: str = "system") -> MCPServer:
        server = MCPServer(
            server_id=public_id("mcp"),
            name=payload.name,
            description=payload.description,
            transport=payload.transport,
            url=payload.url,
            command=payload.command,
            auth_token=payload.authToken,
            enabled=payload.enabled,
            created_by=created_by,
            version=getattr(payload, "version", "") or "1.0.0",
        )
        db.add(server)
        db.commit()
        db.refresh(server)
        event_bus.publish(
            f"MCP server '{server.name}' registered", channel="platform", source="mcp"
        )
        return server

    def update(self, db: Session, server_id: str, payload) -> MCPServer:
        server = self.get(db, server_id)
        server.name = payload.name
        server.description = payload.description
        server.transport = payload.transport
        server.url = payload.url
        server.command = payload.command
        server.enabled = payload.enabled
        # An empty token means "leave it alone", so a client that never receives
        # the secret cannot accidentally erase it on save.
        if payload.authToken:
            server.auth_token = payload.authToken
        db.commit()
        db.refresh(server)
        return server

    def delete(self, db: Session, server_id: str) -> None:
        server = self.get(db, server_id)
        # Remove the mirrored catalogue entries too; leaving them would offer
        # agents tools that can no longer be reached.
        self._remove_mirrored_tools(db, server)
        db.delete(server)
        db.commit()

    # ------------------------------------- Sprint 7 registration contract
    #
    # The Integration Hub sends a single `endpoint` field. Which column that
    # lands in depends on the transport: an http/https/websocket server has a
    # URL, a stdio server has a command line. Collapsing them in the UI keeps
    # one input; splitting them here keeps the existing console, which edits
    # `url` and `command` separately, working unchanged.
    @staticmethod
    def _apply_endpoint(server: MCPServer, transport: str, endpoint: str) -> None:
        if transport == "stdio":
            server.command = endpoint
            server.url = ""
        else:
            server.url = endpoint
            server.command = ""

    def register(self, db: Session, payload, created_by: str = "system") -> MCPServer:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="An MCP server needs a name.",
            )
        if not (payload.endpoint or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    "An MCP server needs an endpoint — a URL for http/https/websocket, "
                    "or a command line for stdio."
                ),
            )

        server = MCPServer(
            server_id=public_id("mcp"),
            name=payload.name.strip(),
            description=payload.description,
            transport=payload.transport,
            auth_token=payload.authToken,
            enabled=payload.enabled,
            version=payload.version or "1.0.0",
            created_by=created_by,
            # Registered, not started. Starting is an explicit action so that
            # adding a server never fires traffic at it as a side effect.
            lifecycle="Stopped",
        )
        self._apply_endpoint(server, payload.transport, payload.endpoint.strip())

        db.add(server)
        db.commit()
        db.refresh(server)

        event_bus.publish(
            f"MCP server '{server.name}' registered",
            channel="platform",
            source="mcp",
            meta={"serverId": server.server_id},
        )
        return server

    def apply(self, db: Session, server_id: str, payload) -> MCPServer:
        """Update from the Sprint 7 contract, merging rather than replacing."""
        server = self.get(db, server_id)

        if (payload.name or "").strip():
            server.name = payload.name.strip()
        server.description = payload.description
        server.transport = payload.transport
        server.enabled = payload.enabled
        if payload.version:
            server.version = payload.version
        if (payload.endpoint or "").strip():
            self._apply_endpoint(server, payload.transport, payload.endpoint.strip())
        # Empty means "leave the stored token alone" — the client never receives
        # it, so saving the form must not be able to erase it.
        if payload.authToken:
            server.auth_token = payload.authToken

        db.commit()
        db.refresh(server)
        return server

    # ------------------------------------------------------------ Discovery
    def _tool_name(self, server: MCPServer, tool_name: str) -> str:
        return f"{TOOL_PREFIX}{server.name}/{tool_name}"

    def _remove_mirrored_tools(self, db: Session, server: MCPServer) -> int:
        prefix = f"{TOOL_PREFIX}{server.name}/"
        stale = list(db.scalars(select(Tool).where(Tool.name.startswith(prefix))))
        for tool in stale:
            db.delete(tool)
        db.commit()
        return len(stale)

    def discover(self, db: Session, server_id: str) -> dict:
        """Ask the server what it offers and mirror it into the catalogue."""
        server = self.get(db, server_id)

        try:
            result = self._rpc(server, "tools/list")
        except HTTPException as exc:
            server.status = "Error"
            server.last_error = str(exc.detail)
            db.commit()
            raise

        tools = result.get("tools", [])
        if not isinstance(tools, list):
            server.status = "Error"
            server.last_error = "tools/list did not return a list"
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"MCP server '{server.name}' returned a malformed tool list.",
            )

        # Replace rather than merge, so a tool removed upstream disappears here.
        self._remove_mirrored_tools(db, server)

        mirrored = []
        for descriptor in tools:
            name = descriptor.get("name")
            if not name:
                continue
            db.add(
                Tool(
                    tool_id=public_id("tool"),
                    name=self._tool_name(server, name),
                    description=descriptor.get("description", ""),
                    category="MCP",
                    status="Loaded",
                    health="Healthy",
                    icon="hub",
                )
            )
            mirrored.append({"name": name, "description": descriptor.get("description", "")})

        server.discovered_tools = mirrored
        server.tool_count = len(mirrored)
        server.status = "Connected"
        server.last_error = None
        server.last_seen_at = _now()
        db.commit()
        db.refresh(server)

        # Capability negotiation is best-effort: a server that exposes tools but
        # not `initialize` is still perfectly usable, so a failure here must not
        # undo a discovery that succeeded.
        try:
            self.capabilities(db, server_id)
        except Exception:  # noqa: BLE001 - optional metadata
            log.debug("Capability negotiation failed for %s", server.name, exc_info=True)

        event_bus.publish(
            f"Discovered {len(mirrored)} tool(s) on MCP server '{server.name}'",
            channel="platform",
            level="success",
            source="mcp",
            meta={"serverId": server.server_id},
        )
        return {"server": self.to_out(server), "tools": mirrored}

    def health(self, db: Session, server_id: str) -> dict:
        """Probe one server without changing what is mirrored."""
        server = self.get(db, server_id)
        started = time.perf_counter()
        try:
            self._rpc(server, "tools/list")
        except HTTPException as exc:
            server.status = "Error"
            server.last_error = str(exc.detail)
            # A server that was Running and has stopped answering is in Error;
            # one that was never started stays Stopped, because failing to
            # reach something nobody asked to run is not a fault.
            if server.lifecycle in ("Running", "Starting"):
                server.lifecycle = "Error"
            db.commit()
            return {
                "serverId": server.server_id,
                "available": False,
                "error": str(exc.detail),
            }

        elapsed = int((time.perf_counter() - started) * 1000)
        server.status = "Connected"
        server.last_error = None
        server.last_seen_at = _now()
        if server.lifecycle in ("Error", "Starting") and server.enabled:
            server.lifecycle = "Running"
        db.commit()
        return {"serverId": server.server_id, "available": True, "latencyMs": elapsed}

    # ---------------------------------------------------------- Lifecycle
    #
    # An MCP server reached over HTTP is someone else's process — the platform
    # cannot fork it. "Start" therefore means: enable the registration, open the
    # connection, negotiate capabilities and mirror what the server offers.
    # "Stop" means: disable it and withdraw its mirrored tools, so no agent can
    # route to a server the operator has taken out of service. Both are real
    # state changes with real consequences, not a status label being repainted.
    def start(self, db: Session, server_id: str) -> MCPServer:
        server = self.get(db, server_id)

        server.enabled = True
        server.lifecycle = "Starting"
        db.commit()

        try:
            self.discover(db, server_id)
        except HTTPException:
            server = self.get(db, server_id)
            server.lifecycle = "Error"
            db.commit()
            db.refresh(server)
            raise

        server = self.get(db, server_id)
        server.lifecycle = "Running"
        db.commit()
        db.refresh(server)

        event_bus.publish(
            f"MCP server '{server.name}' started",
            channel="platform",
            level="success",
            source="mcp",
            meta={"serverId": server.server_id},
        )
        return server

    def stop(self, db: Session, server_id: str) -> MCPServer:
        server = self.get(db, server_id)

        server.lifecycle = "Stopping"
        db.commit()

        # Withdrawing the mirrored tools is the part that makes stopping real:
        # leaving them would offer agents a route to a server that is meant to
        # be out of service.
        removed = self._remove_mirrored_tools(db, server)

        server = self.get(db, server_id)
        server.enabled = False
        server.lifecycle = "Stopped"
        server.status = "Disconnected"
        server.tool_count = 0
        db.commit()
        db.refresh(server)

        event_bus.publish(
            f"MCP server '{server.name}' stopped — {removed} tool(s) withdrawn",
            channel="platform",
            level="warning",
            source="mcp",
            meta={"serverId": server.server_id},
        )
        return server

    def restart(self, db: Session, server_id: str) -> MCPServer:
        self.stop(db, server_id)
        return self.start(db, server_id)

    def capabilities(self, db: Session, server_id: str) -> dict:
        """Negotiate with the server and record what it advertises.

        `initialize` is the MCP handshake. A server that does not implement it
        still answers the individual list calls, so the capability set falls
        back to whichever of tools/resources/prompts actually respond — which is
        the same question asked a slower way.
        """
        server = self.get(db, server_id)
        advertised: list[str] = []

        try:
            result = self._rpc(
                server,
                "initialize",
                {
                    "protocolVersion": "2024-11-05",
                    "clientInfo": {"name": "PrimeAgenticOS", "version": "1.0.0"},
                    "capabilities": {},
                },
            )
        except HTTPException:
            result = {}

        declared = result.get("capabilities") if isinstance(result, dict) else None
        if isinstance(declared, dict):
            advertised = sorted(declared.keys())

        server_info = result.get("serverInfo") if isinstance(result, dict) else None
        if isinstance(server_info, dict) and server_info.get("version"):
            server.version = str(server_info["version"])[:20]

        resources = self._list_safely(server, "resources/list", "resources")
        prompts = self._list_safely(server, "prompts/list", "prompts")

        if not advertised:
            advertised = [
                name
                for name, present in (
                    ("tools", bool(server.discovered_tools)),
                    ("resources", bool(resources)),
                    ("prompts", bool(prompts)),
                )
                if present
            ]

        server.capabilities = advertised
        server.discovered_resources = resources
        server.discovered_prompts = prompts
        server.resource_count = len(resources)
        server.prompt_count = len(prompts)
        db.commit()
        db.refresh(server)

        return {
            "serverId": server.server_id,
            "capabilities": advertised,
            "tools": server.discovered_tools or [],
            "resources": resources,
            "prompts": prompts,
        }

    def _list_safely(self, server: MCPServer, method: str, key: str) -> list:
        """A list call whose absence is not an error.

        `resources/list` and `prompts/list` are optional in the MCP spec, so a
        server that does not implement them answers with a JSON-RPC error. That
        means "not offered", not "broken", and must not fail the whole probe.
        """
        try:
            result = self._rpc(server, method)
        except HTTPException:
            return []
        items = result.get(key, [])
        return items if isinstance(items, list) else []

    # ------------------------------------------------------------ Invocation
    def call_tool(
        self, db: Session, server_id: str, tool_name: str, arguments: dict | None = None
    ) -> dict:
        """Invoke a tool on the server and normalise the MCP content envelope."""
        server = self.get(db, server_id)
        if not server.enabled:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"MCP server '{server.name}' is disabled.",
            )

        started = time.perf_counter()
        result = self._rpc(
            server, "tools/call", {"name": tool_name, "arguments": arguments or {}}
        )
        elapsed = max(int((time.perf_counter() - started) * 1000), 1)

        # MCP returns a list of content blocks; flatten the text ones so the
        # caller gets a plain string like every other tool produces.
        blocks = result.get("content", [])
        text = "\n".join(
            b.get("text", "") for b in blocks if isinstance(b, dict) and b.get("type") == "text"
        )

        return {
            "serverId": server.server_id,
            "tool": tool_name,
            "success": not result.get("isError", False),
            "output": text or result,
            "durationMs": elapsed,
        }

    # ---------------------------------------------------------------- Output
    def to_out(self, server: MCPServer) -> dict:
        return {
            "serverId": server.server_id,
            "name": server.name,
            "description": server.description,
            "transport": server.transport,
            "url": server.url,
            "command": server.command,
            # The token is never returned; only whether one is configured.
            "hasAuthToken": bool(server.auth_token),
            "status": server.status,
            "lastError": server.last_error,
            "enabled": server.enabled,
            "toolCount": server.tool_count,
            "discoveredTools": server.discovered_tools or [],
            "createdBy": server.created_by,
            "createdAt": server.created_at,
            "lastSeenAt": server.last_seen_at,
        }

    def to_integration_out(self, server: MCPServer) -> dict:
        """The Sprint 7 shape, used by the Integration Hub.

        Separate from `to_out` above because the two contracts differ in one
        load-bearing way: `status` here is the *lifecycle*, while the existing
        `/mcp/servers` response keeps returning the connection verdict its
        console has always rendered. One shape serving both would have meant
        changing what an existing client receives.
        """
        return {
            "serverId": server.server_id,
            "name": server.name,
            "description": server.description,
            "version": server.version or "1.0.0",
            # A stdio server is registered by command, not URL; showing the
            # command is what an operator needs to identify it.
            "transport": server.transport,
            "endpoint": server.url or server.command,
            "status": server.lifecycle or "Stopped",
            "authenticated": bool(server.auth_token),
            "capabilities": server.capabilities or [],
            "toolCount": server.tool_count,
            "resourceCount": server.resource_count,
            "promptCount": server.prompt_count,
            "createdAt": server.created_at,
            "updatedAt": server.updated_at or server.created_at,
            "tools": server.discovered_tools or [],
            "resources": server.discovered_resources or [],
            "prompts": server.discovered_prompts or [],
            "enabled": server.enabled,
            "lastError": server.last_error,
            "lastSeenAt": server.last_seen_at,
        }


mcp_service = MCPService()
