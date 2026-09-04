"""Live end-to-end check of the Sprint 21 API over real HTTP: the Embedded
n8n Workflow Automation Studio — connection, dashboard, workflows,
executions, credentials, governance, cross-engine invocation and search —
plus a regression check that the pre-existing single-instance n8n
integration (`n8n_client`, the Workflow Studio "n8n" node, `/llm/integrations`)
is untouched.

No fabricated n8n data is asserted here: `N8N_BASE_URL`/`N8N_API_KEY` are
explicitly cleared before Django boots (regardless of what a developer's real
`backend/.env` might set them to), so the workspace is deterministically
expected to start disconnected and empty. What *is* verified is that a
connection attempt makes a genuine outbound call and is rejected — not
silently recorded as a success — and that every action requiring a real n8n
connection reports that honestly (409/502), never a fabricated 200.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s21-smoke-{uuid.uuid4().hex}.db"
os.environ["DATABASE_URL"] = f"sqlite:///{db.as_posix()}"
os.environ["SEED_ON_STARTUP"] = "false"
os.environ["ALLOWED_HOSTS"] = "testserver"
# Deterministic "unconfigured" state, independent of whatever a developer's
# real backend/.env sets for the pre-existing Workflow Studio "n8n" node.
os.environ["N8N_BASE_URL"] = ""
os.environ["N8N_API_KEY"] = ""
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import json  # noqa: E402

import django  # noqa: E402

django.setup()

from django.test import Client  # noqa: E402

import app.models  # noqa: E402,F401
from app.db.seed import seed  # noqa: E402
from app.db.seed_admin import seed_admin  # noqa: E402
from app.db.seed_n8n import seed_n8n  # noqa: E402
from app.db.seed_platform import seed_platform  # noqa: E402
from app.db.session import Base, SessionLocal, engine  # noqa: E402

Base.metadata.create_all(bind=engine)
with SessionLocal() as s:
    seed(s)
    seed_admin(s)
    seed_platform(s)
    seed_n8n(s)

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
    return c.post(f"/api/v1{p}", data=json.dumps(body or {}), content_type="application/json", **H)


def PUT(p, body=None):
    return c.put(f"/api/v1{p}", data=json.dumps(body or {}), content_type="application/json", **H)


print("\n== Regression: pre-existing single-instance n8n integration is untouched ==")
r = GET("/llm/integrations")
check(
    "GET /llm/integrations still reports an n8n entry",
    r.status_code == 200 and any(i["name"] == "n8n" for i in r.json()["integrations"]),
    r.content[:300],
)

print("\n== Connection (unconfigured -> legitimately disconnected) ==")
r = GET("/n8n/connection")
check("GET connection", r.status_code == 200, r.status_code)
conn = r.json()
check("connection starts disconnected, not fabricated", conn["status"] == "disconnected" and conn["baseUrl"] == "", conn)

r = POST("/n8n/connection/test")
check("POST connection/test reports not connected honestly", r.status_code == 200 and r.json()["connected"] is False, r.content[:300])

r = PUT("/n8n/connection", {"baseUrl": "http://127.0.0.1:59999", "apiKey": "definitely-not-real"})
check(
    "reject a connection n8n itself would refuse (502, not a fabricated success)",
    r.status_code == 502,
    r.content[:300],
)

print("\n== Dashboard (no real instance configured -> legitimately empty) ==")
r = GET("/n8n/dashboard")
check("GET dashboard", r.status_code == 200, r.status_code)
d = r.json()
check(
    "dashboard has every KPI",
    all(
        k in d
        for k in (
            "activeWorkflows", "inactiveWorkflows", "executionsToday", "successfulExecutionsToday",
            "failedExecutionsToday", "runningExecutions", "averageExecutionTimeMs", "successRate",
            "executionsThisMonth", "failedExecutionsThisMonth", "totalCredentials", "connected",
        )
    ),
    d,
)
check("no fabricated workflows when n8n is unconfigured", d["activeWorkflows"] == 0 and d["connected"] is False, d)

print("\n== Workflows (empty, honestly) ==")
r = GET("/n8n/workflows")
check("GET workflows (empty)", r.status_code == 200 and r.json()["workflows"] == [], r.content[:300])

r = POST("/n8n/workflows", {"name": ""})
check("reject a nameless workflow (422)", r.status_code == 422, r.status_code)

r = POST("/n8n/workflows", {"name": "Test Workflow", "nodes": []})
check("reject creating a workflow with no connection (409, not fabricated)", r.status_code == 409, r.content[:300])

r = GET("/n8n/workflows/does-not-exist")
check("GET missing workflow with no connection is 404", r.status_code == 404, r.status_code)

print("\n== Executions (empty, honestly) ==")
r = GET("/n8n/executions")
check("GET executions (empty)", r.status_code == 200 and r.json()["executions"] == [], r.content[:300])

r = POST("/n8n/executions", {"workflowId": "wf_1", "input": {}})
check("reject executing with no connection (409, not fabricated)", r.status_code == 409, r.content[:300])

print("\n== Credentials (derived from workflows -> empty, honestly) ==")
r = GET("/n8n/credentials")
check("GET credentials (empty)", r.status_code == 200 and r.json()["credentials"] == [], r.content[:300])

r = GET("/n8n/credentials/does-not-exist")
check("GET missing credential is 404", r.status_code == 404, r.status_code)

print("\n== Catalog (projects/users/tags/webhooks, empty honestly) ==")
r = GET("/n8n/projects")
check("GET projects (empty)", r.status_code == 200 and r.json()["projects"] == [], r.content[:300])

r = GET("/n8n/users")
check("GET users (empty — no Enterprise user listing via the public API)", r.status_code == 200 and r.json()["users"] == [], r.content[:300])

r = GET("/n8n/tags")
check("GET tags (empty)", r.status_code == 200 and r.json()["tags"] == [], r.content[:300])

r = GET("/n8n/webhooks")
check("GET webhooks (empty)", r.status_code == 200 and r.json()["webhooks"] == [], r.content[:300])

print("\n== Governance ==")
r = GET("/n8n/governance")
check("GET governance policy (lazily-created default, not 404)", r.status_code == 200 and r.json()["executionPolicy"] == "allow", r.content[:300])

r = GET("/n8n/governance/audit")
check("GET audit log (empty before any change)", r.status_code == 200 and r.json()["events"] == [], r.content[:300])

r = PUT("/n8n/governance", {**GET("/n8n/governance").json(), "executionPolicy": "approval"})
check("PUT governance policy persists a real change", r.status_code == 200 and r.json()["executionPolicy"] == "approval", r.content[:300])

r = GET("/n8n/governance/audit")
check("'governance/audit' resolves to the audit view, not the policy view, and now has a real entry", "events" in r.json() and len(r.json()["events"]) >= 1, r.content[:300])

print("\n== Cross-engine invocation ==")
r = POST("/n8n/agentic/invoke", {"workflowId": "wf_1", "source": "dify", "sourceId": "app_1", "environment": "development", "requiresApproval": True})
check("an invocation requiring approval is held, not run (202, status=waiting)", r.status_code == 202 and r.json()["status"] == "waiting", r.content[:300])

r = POST("/n8n/agentic/invoke", {"workflowId": "wf_1", "source": "agent", "environment": "development", "requiresApproval": False})
check("an invocation with no connection is rejected honestly (409)", r.status_code == 409, r.content[:300])

print("\n== Search ==")
r = GET("/n8n/search?q=anything")
check("GET search (empty)", r.status_code == 200 and r.json()["workflows"] == [] and r.json()["total"] == 0, r.content[:300])

print(f"\n{ok} passed, {fail} failed")
if fail:
    raise SystemExit(1)
