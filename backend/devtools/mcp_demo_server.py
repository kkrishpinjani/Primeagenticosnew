"""A minimal Model Context Protocol server, for exercising the Integration Hub.

Speaks the four JSON-RPC methods the platform calls — `initialize`,
`tools/list`, `resources/list`, `prompts/list` — plus `tools/call`, over HTTP.
It is a real MCP endpoint, not a mock of one: the platform's client cannot tell
it apart from any other server, which is the point.

    python devtools/mcp_demo_server.py            # binds 127.0.0.1:9100
    python devtools/mcp_demo_server.py 9200       # or another port

Then register it in the Integration Hub with transport `http` and endpoint
`http://127.0.0.1:9100/rpc`, and press Start.
"""

import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

TOOLS = [
    {
        "name": "echo",
        "description": "Returns whatever text it is given.",
        "inputSchema": {
            "type": "object",
            "properties": {"text": {"type": "string"}},
            "required": ["text"],
        },
    },
    {
        "name": "word_count",
        "description": "Counts the words in a passage of text.",
        "inputSchema": {
            "type": "object",
            "properties": {"text": {"type": "string"}},
            "required": ["text"],
        },
    },
    {
        "name": "utc_now",
        "description": "The current UTC timestamp in ISO-8601.",
        "inputSchema": {"type": "object", "properties": {}},
    },
]

RESOURCES = [
    {
        "uri": "demo://runbook/incident",
        "name": "Incident runbook",
        "description": "The on-call escalation path.",
        "mimeType": "text/markdown",
    },
    {
        "uri": "demo://policy/retention",
        "name": "Retention policy",
        "description": "How long each data class is kept.",
        "mimeType": "text/markdown",
    },
]

PROMPTS = [
    {
        "name": "summarise",
        "description": "Summarise a document in five bullet points.",
        "arguments": [{"name": "document", "required": True}],
    },
]


def handle(method: str, params: dict) -> dict:
    if method == "initialize":
        return {
            "protocolVersion": "2024-11-05",
            "serverInfo": {"name": "PrimeAgenticOS demo MCP", "version": "2.1.0"},
            "capabilities": {"tools": {}, "resources": {}, "prompts": {}},
        }
    if method == "tools/list":
        return {"tools": TOOLS}
    if method == "resources/list":
        return {"resources": RESOURCES}
    if method == "prompts/list":
        return {"prompts": PROMPTS}
    if method == "tools/call":
        name = params.get("name")
        arguments = params.get("arguments") or {}
        if name == "echo":
            text = str(arguments.get("text", ""))
        elif name == "word_count":
            text = str(len(str(arguments.get("text", "")).split()))
        elif name == "utc_now":
            from datetime import UTC, datetime

            text = datetime.now(UTC).isoformat()
        else:
            return {"content": [{"type": "text", "text": f"No such tool: {name}"}], "isError": True}
        return {"content": [{"type": "text", "text": text}], "isError": False}
    raise KeyError(method)


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):  # noqa: N802 - BaseHTTPRequestHandler's naming
        length = int(self.headers.get("Content-Length", 0))
        try:
            request = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            self._send({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}})
            return

        method = request.get("method", "")
        try:
            result = handle(method, request.get("params") or {})
            body = {"jsonrpc": "2.0", "id": request.get("id"), "result": result}
        except KeyError:
            body = {
                "jsonrpc": "2.0",
                "id": request.get("id"),
                "error": {"code": -32601, "message": f"Method not found: {method}"},
            }
        print(f"  -> {method}")
        self._send(body)

    def _send(self, body: dict):
        payload = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *args):
        """Silence the default access log; the handler prints the method instead."""


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 9100
    print(f"Demo MCP server on http://127.0.0.1:{port}/rpc")
    print(f"  {len(TOOLS)} tools, {len(RESOURCES)} resources, {len(PROMPTS)} prompts")
    print("Register it in the Integration Hub with transport 'http'.\n")
    HTTPServer(("127.0.0.1", port), Handler).serve_forever()
