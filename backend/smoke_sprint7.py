"""Live end-to-end check of the Sprint 7 API over real HTTP.

Boots Django against a throwaway SQLite database, seeds it, logs in as the demo
admin and exercises every Integration Hub route through the actual request
cycle: authentication, permissions, views, services, database.
"""

import hashlib
import hmac
import json
import os
import pathlib
import tempfile
import time
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s7-smoke-{uuid.uuid4().hex}.db"
os.environ["DATABASE_URL"] = f"sqlite:///{db.as_posix()}"
os.environ["SEED_ON_STARTUP"] = "false"
# Django's test Client sends Host: testserver, which ALLOWED_HOSTS must accept.
os.environ["ALLOWED_HOSTS"] = "testserver"
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django  # noqa: E402

django.setup()

from django.test import Client  # noqa: E402

import app.models  # noqa: E402,F401
from app.db.seed import seed  # noqa: E402
from app.db.seed_admin import seed_admin  # noqa: E402
from app.db.seed_integration import seed_integration  # noqa: E402
from app.db.seed_platform import seed_platform  # noqa: E402
from app.db.session import Base, SessionLocal, engine  # noqa: E402

Base.metadata.create_all(bind=engine)
with SessionLocal() as s:
    seed(s)
    seed_admin(s)
    seed_platform(s)
    seed_integration(s)

c = Client()
r = c.post(
    "/api/v1/auth/login",
    data=json.dumps({"email": "admin@primeagentic.ai", "password": "Prime@123"}),
    content_type="application/json",
)
assert r.status_code == 200, (r.status_code, r.content[:300])
H = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['accessToken']}"}

ok = 0
fail = 0


def check(label, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print(f"  PASS  {label}")
    else:
        fail += 1
        print(f"  FAIL  {label}  {extra}")


def GET(p):
    return c.get(f"/api/v1{p}", **H)


def POST(p, body=None):
    return c.post(
        f"/api/v1{p}", data=json.dumps(body or {}), content_type="application/json", **H
    )


def PUT(p, body=None):
    return c.put(
        f"/api/v1{p}", data=json.dumps(body or {}), content_type="application/json", **H
    )


def DELETE(p):
    return c.delete(f"/api/v1{p}", **H)


print("\n== Dashboard & health ==")
r = GET("/integrations/dashboard")
d = r.json()
check("GET /integrations/dashboard", r.status_code == 200, r.content[:200])
for k in [
    "totalMCPServers",
    "activeMCPServers",
    "installedConnectors",
    "connectedProviders",
    "marketplaceAssets",
    "webhooks",
    "runningSyncJobs",
    "failedSyncJobs",
]:
    check(f"  dashboard.{k}", k in d)
check("GET /integrations/health", GET("/integrations/health").status_code == 200)
check("GET /integrations/quota", GET("/integrations/quota").status_code == 200)

print("\n== MCP servers ==")
r = POST(
    "/integrations/mcp/servers",
    {
        "name": "Smoke MCP",
        "transport": "http",
        "endpoint": "http://127.0.0.1:59999/rpc",
        "version": "1.2.0",
        "authToken": "tkn",
    },
)
check("POST register", r.status_code == 201, r.content[:200])
sid = r.json()["serverId"]
check("  status is a lifecycle value", r.json()["status"] == "Stopped", r.json().get("status"))
check(
    "  authenticated true, token absent",
    r.json()["authenticated"] is True and "tkn" not in r.content.decode(),
)
r = GET("/integrations/mcp/servers")
check("GET list", r.status_code == 200 and len(r.json()["servers"]) == 1)
r = PUT(
    f"/integrations/mcp/servers/{sid}",
    {
        "name": "Smoke MCP v2",
        "transport": "http",
        "endpoint": "http://127.0.0.1:59999/rpc",
        "authToken": "",
    },
)
check("PUT update", r.status_code == 200 and r.json()["name"] == "Smoke MCP v2")
r = POST(f"/integrations/mcp/servers/{sid}/start")
check("POST start against a dead endpoint fails honestly", r.status_code >= 400, r.status_code)
check("  and lands in Error", GET(f"/integrations/mcp/servers/{sid}").json()["status"] == "Error")
check("POST stop", POST(f"/integrations/mcp/servers/{sid}/stop").status_code == 200)
check("legacy /mcp/servers still works", GET("/mcp/servers").status_code == 200)
check("DELETE", DELETE(f"/integrations/mcp/servers/{sid}").status_code == 204)

print("\n== Connectors ==")
r = GET("/integrations/connectors")
cons = r.json()["connectors"]
check("GET catalogue", r.status_code == 200 and len(cons) >= 25, len(cons))
cats = {x["category"] for x in cons}
check(
    "  all 11 brief categories present",
    {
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
    }
    <= cats,
    sorted(cats),
)
names = {x["name"] for x in cons}
check(
    "  brief-named connectors present",
    {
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
    }
    <= names,
)
r = POST("/integrations/connectors/github/install", {"credentials": {"token": "ghp_invalid"}})
check("POST install", r.status_code == 201, r.content[:200])
cid = r.json()["connectorId"]
check("  probed on install, real verdict recorded", r.json()["status"] in ("Error", "Installed"))
check("  no credential in the response", "ghp_invalid" not in r.content.decode())
r = POST(f"/integrations/connectors/{cid}/test")
check("POST test makes a real call", r.status_code == 200 and "reachable" in r.json())
r = POST(f"/integrations/connectors/{cid}/sync")
check(
    "POST sync produces a job",
    r.status_code == 200 and r.json()["status"] in ("Completed", "Failed"),
    r.content[:200],
)
check(
    "  a failed sync carries the vendor error",
    bool(r.json().get("errorMessage")) or r.json()["status"] == "Completed",
)
check(
    "POST enable",
    POST(f"/integrations/connectors/{cid}/enable", {"enabled": False}).status_code == 200,
)
check("GET sync jobs", GET("/integrations/sync/jobs").status_code == 200)
check("POST sync/run-due", POST("/integrations/sync/run-due").status_code == 200)
check("DELETE connector", DELETE(f"/integrations/connectors/{cid}").status_code == 204)

print("\n== Marketplace ==")
r = GET("/integrations/marketplace")
m = r.json()
check("GET marketplace", r.status_code == 200 and len(m["assets"]) >= 12, len(m.get("assets", [])))
types = {a["type"] for a in m["assets"]}
check(
    "  all 7 asset types reachable",
    {"Agent", "Workflow", "Tool", "Prompt", "Knowledge Pack", "Template", "Evaluation"} <= types,
    sorted(types),
)
tmpl = next(a for a in m["assets"] if a["name"] == "Incident Triage Template")
r = POST(f"/integrations/marketplace/{tmpl['assetId']}/install")
check("POST install template", r.status_code == 201, r.content[:200])
check("  materialised a real workflow", r.json()["created"] == "workflow")
r = POST(f"/integrations/marketplace/{tmpl['assetId']}/rate", {"rating": 4.5, "comment": "solid"})
check("POST rate", r.status_code == 200 and r.json()["ratingsCount"] == 1)
check("GET installed", GET("/integrations/marketplace/installed").status_code == 200)
check("POST update", POST(f"/integrations/marketplace/{tmpl['assetId']}/update").status_code == 200)
check("DELETE uninstall", DELETE(f"/integrations/marketplace/{tmpl['assetId']}").status_code == 200)
prompt = next(a for a in m["assets"] if a["type"] == "Prompt")
r = POST(f"/integrations/marketplace/{prompt['assetId']}/install")
check(
    "POST install prompt -> chatflow",
    r.status_code == 201 and r.json()["created"] == "chatflow",
    r.content[:200],
)
check("legacy /marketplace still works", GET("/marketplace").status_code == 200)

print("\n== OAuth ==")
r = GET("/integrations/oauth/providers")
provs = r.json()["providers"]
check("GET providers", r.status_code == 200 and len(provs) == 10, len(provs))
check(
    "  all 10 brief providers",
    {p["providerId"] for p in provs}
    == {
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
    },
)
check("  unconfigured reported honestly", all(p["configured"] is False for p in provs))
check("GET connections", GET("/integrations/oauth/connections").status_code == 200)
r = POST("/integrations/oauth/google/connect")
check("POST connect without credentials refuses 422", r.status_code == 422, r.status_code)
check("  and names the variable", "OAUTH_GOOGLE_CLIENT_ID" in r.content.decode())
os.environ["OAUTH_GITHUB_CLIENT_ID"] = "cid"
os.environ["OAUTH_GITHUB_CLIENT_SECRET"] = "sec"
r = POST("/integrations/oauth/github/connect")
check(
    "POST connect with credentials returns a real authorize URL",
    r.status_code == 200
    and r.json()["authorizationUrl"].startswith("https://github.com/login/oauth/authorize?"),
    r.content[:200],
)
check(
    "callback route is public",
    c.get("/api/v1/integrations/oauth/callback?error=denied").status_code == 200,
)

print("\n== Webhooks ==")
r = POST(
    "/integrations/webhooks",
    {
        "name": "Smoke out",
        "direction": "Outgoing",
        "endpoint": "http://127.0.0.1:59998/hook",
        "retryCount": 0,
        "events": ["workflow.run.completed"],
    },
)
check("POST create outgoing", r.status_code == 201, r.content[:200])
wid = r.json()["webhookId"]
check(
    "  secret configured, value absent",
    r.json()["secretConfigured"] is True and "secret" not in r.json(),
)
r = POST("/integrations/webhooks", {"name": "Smoke in", "direction": "Incoming"})
check("POST create incoming", r.status_code == 201, r.content[:200])
iid = r.json()["webhookId"]
iurl = r.json()["endpoint"]
check("  incoming URL is generated", "/integrations/webhooks/incoming/" in iurl, iurl)
r = POST(f"/integrations/webhooks/{wid}/test")
check(
    "POST test outgoing makes a real delivery",
    r.status_code == 200 and r.json()["delivered"] is False,
    r.content[:200],
)
check("  and records the transport error", bool(r.json().get("error")))
r = POST(f"/integrations/webhooks/{iid}/test")
check("POST test incoming returns the signing recipe", r.status_code == 200 and "sampleSignature" in r.json())
r = POST(f"/integrations/webhooks/{iid}/secret")
check("POST reveal secret", r.status_code == 200 and bool(r.json()["secret"]))
sec = r.json()["secret"]

slug = iurl.rsplit("/", 1)[-1]
body = json.dumps({"event": "push", "data": {"ref": "main"}})
ts = int(time.time())
sig = "t={0},v1={1}".format(
    ts, hmac.new(sec.encode(), f"{ts}.{body}".encode(), hashlib.sha256).hexdigest()
)
r = c.post(
    f"/api/v1/integrations/webhooks/incoming/{slug}",
    data=body,
    content_type="application/json",
    HTTP_X_PRIMEAGENTIC_SIGNATURE=sig,
)
check(
    "public incoming accepts a valid signature (no bearer token)",
    r.status_code == 200 and r.json()["processed"] is True,
    r.content[:200],
)
r = c.post(
    f"/api/v1/integrations/webhooks/incoming/{slug}",
    data=body,
    content_type="application/json",
    HTTP_X_PRIMEAGENTIC_SIGNATURE=f"t={ts},v1=deadbeef",
)
check("public incoming refuses a forged signature", r.status_code == 401, r.status_code)
r = c.post(
    f"/api/v1/integrations/webhooks/incoming/{slug}", data=body, content_type="application/json"
)
check("public incoming refuses an unsigned request", r.status_code == 401, r.status_code)
check("GET deliveries", len(GET("/integrations/webhooks/deliveries").json()["deliveries"]) >= 3)
check(
    "PUT update",
    PUT(
        f"/integrations/webhooks/{wid}",
        {
            "name": "Smoke out 2",
            "direction": "Outgoing",
            "endpoint": "http://127.0.0.1:59998/hook",
            "rotateSecret": True,
        },
    ).status_code
    == 200,
)
check("DELETE", DELETE(f"/integrations/webhooks/{wid}").status_code == 204)

print("\n== Health probing & API gateway ==")
r = POST("/integrations/health/evaluate")
check(
    "POST health/evaluate probes for real",
    r.status_code == 200 and "evaluated" in r.json(),
    r.content[:200],
)
r = POST(
    "/integrations/endpoints",
    {"name": "Smoke API", "method": "GET", "url": "http://127.0.0.1:59997/x"},
)
check("POST endpoint", r.status_code == 201, r.content[:200])
eid = r.json()["endpointId"]
check("  unauthenticated endpoint reports authenticated=false", r.json()["authenticated"] is False)
check("GET endpoints", GET("/integrations/endpoints").status_code == 200)
check(
    "POST call reaches the network and reports the failure",
    POST(f"/integrations/endpoints/{eid}/call").status_code == 502,
)
check("DELETE endpoint", DELETE(f"/integrations/endpoints/{eid}").status_code == 204)

for auth_type, creds in [
    ("bearer", {"token": "tok_secret_value"}),
    ("basic", {"username": "u", "password": "pw_secret_value"}),
    ("header", {"header": "X-API-Key", "value": "hdr_secret_value"}),
]:
    r = POST(
        "/integrations/endpoints",
        {
            "name": f"Smoke {auth_type}",
            "method": "POST",
            "url": "https://api.example.invalid/x",
            "authType": auth_type,
            "credentials": creds,
            "headers": {"X-Trace": "smoke"},
        },
    )
    check(f"POST endpoint with {auth_type} auth", r.status_code == 201, r.content[:200])
    check(f"  authenticated=true for {auth_type}", r.json()["authenticated"] is True)
    check(
        f"  no {auth_type} credential in the response",
        not any(v.endswith("secret_value") for v in creds.values() if v in r.content.decode()),
    )
    listed = GET("/integrations/endpoints").content.decode()
    check(f"  no {auth_type} credential in the list", "secret_value" not in listed)
    DELETE(f"/integrations/endpoints/{r.json()['endpointId']}")

print("\n== Sprint 1-6 regression ==")
for p in [
    "/dashboard/overview",
    "/agents",
    "/tools",
    "/workflows",
    "/knowledge",
    "/runtime/dashboard",
    "/admin/dashboard",
    "/admin/users",
    "/marketplace",
    "/mcp/servers",
    "/approvals",
    "/crew",
]:
    status = GET(p).status_code
    check(f"GET {p}", status == 200, status)

print(f"\n{'=' * 54}\n  PASSED {ok}   FAILED {fail}\n{'=' * 54}")
raise SystemExit(1 if fail else 0)
