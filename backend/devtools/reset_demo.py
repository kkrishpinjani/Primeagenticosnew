"""Put the Integration Hub into a clean state for a live demo.

Leaves in place what makes the hub look inhabited — the registered MCP server,
the webhooks, the API endpoint — and removes what the presenter wants to create
on stage: the installed connectors and any installed marketplace assets. The
MCP server is left Stopped so Start can be pressed live.

    python devtools/reset_demo.py
"""

import json
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:8000/api/v1"


def call(path, token=None, method="GET", body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(f"{BASE}{path}", data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=60) as response:
            text = response.read().decode()
            return response.status, (json.loads(text) if text else {})
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()[:200].decode(errors="replace")


status, payload = call(
    "/auth/login", method="POST", body={"email": "admin@primeagentic.ai", "password": "Prime@123"}
)
if status != 200:
    raise SystemExit(f"Could not sign in ({status}): {payload}")
token = payload["accessToken"]

# --- connectors: removed, so they can be installed on stage ---------------
_, catalogue = call("/integrations/connectors", token)
for connector in catalogue["connectors"]:
    if connector["installed"]:
        call(f"/integrations/connectors/{connector['connectorId']}", token, "DELETE")
        print(f"  removed connector   {connector['name']}")

# --- marketplace: uninstalled, so installs are live ----------------------
_, marketplace = call("/integrations/marketplace", token)
for asset in marketplace["assets"]:
    if asset["installed"]:
        call(f"/integrations/marketplace/{asset['assetId']}", token, "DELETE")
        print(f"  removed asset       {asset['name']}")

# --- MCP: kept registered, but stopped so Start is a live action ---------
_, servers = call("/integrations/mcp/servers", token)
for server in servers["servers"]:
    if server["status"] != "Stopped":
        call(f"/integrations/mcp/servers/{server['serverId']}/stop", token, "POST")
        print(f"  stopped MCP server  {server['name']}")

_, dashboard = call("/integrations/dashboard", token)
_, webhooks = call("/integrations/webhooks", token)
_, marketplace = call("/integrations/marketplace", token)

print("\nDemo state ready:")
print(f"  MCP servers registered   {dashboard['totalMCPServers']} (running: {dashboard['activeMCPServers']})")
print(f"  Connectors installed     {dashboard['installedConnectors']} of {dashboard['availableConnectors']}")
print(f"  Marketplace assets       {dashboard['marketplaceAssets']} ({dashboard['installedAssets']} installed)")
print(f"  Webhooks                 {len(webhooks['webhooks'])}")
print(f"  API endpoints            {dashboard['apiEndpoints']}")

types = sorted({a["type"] for a in marketplace["assets"]})
print(f"  Asset types available    {', '.join(types)}")
