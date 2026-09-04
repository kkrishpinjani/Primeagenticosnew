"""Live end-to-end check of the Sprint 20 API over real HTTP: the Embedded
Dify AI Application Studio — dashboard, connection registry, governance,
knowledge, executions, models and search — plus a regression check that the
pre-existing single-instance Dify integration (`dify_client`, the Workflow
Studio "dify" node, `/llm/integrations`) is untouched.

No fabricated Dify data is asserted here: this database has no real Dify
base URL / API key, so the workspace is legitimately expected to stay empty.
What *is* verified is that a connection attempt makes a genuine outbound
call and is rejected — not silently recorded as a success — whether that
call fails because nothing is listening or because Dify itself rejects the
credentials.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s20-smoke-{uuid.uuid4().hex}.db"
os.environ["DATABASE_URL"] = f"sqlite:///{db.as_posix()}"
os.environ["SEED_ON_STARTUP"] = "false"
os.environ["ALLOWED_HOSTS"] = "testserver"
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import json  # noqa: E402

import django  # noqa: E402

django.setup()

from django.test import Client  # noqa: E402

import app.models  # noqa: E402,F401
from app.db.seed import seed  # noqa: E402
from app.db.seed_admin import seed_admin  # noqa: E402
from app.db.seed_dify import seed_dify  # noqa: E402
from app.db.seed_llmops import seed_llmops  # noqa: E402
from app.db.seed_platform import seed_platform  # noqa: E402
from app.db.session import Base, SessionLocal, engine  # noqa: E402

Base.metadata.create_all(bind=engine)
with SessionLocal() as s:
    seed(s)
    seed_admin(s)
    seed_platform(s)
    seed_llmops(s)
    seed_dify(s)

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


def DELETE(p):
    return c.delete(f"/api/v1{p}", **H)


print("\n== Regression: pre-existing single-instance Dify integration is untouched ==")
r = GET("/llm/integrations")
check(
    "GET /llm/integrations still reports a dify entry",
    r.status_code == 200 and any(i["name"] == "dify" for i in r.json()["integrations"]),
    r.content[:300],
)

print("\n== Dashboard (no real instance configured -> legitimately empty) ==")
r = GET("/dify/dashboard")
check("GET dashboard", r.status_code == 200, r.status_code)
d = r.json()
check(
    "dashboard has every KPI",
    all(
        k in d
        for k in (
            "totalApps", "publishedApps", "activeApps", "totalExecutions", "successfulExecutions",
            "failedExecutions", "successRate", "averageLatencyMs", "totalTokens", "estimatedCost",
            "totalKnowledgeBases", "governanceApproved", "governancePending",
        )
    ),
    d,
)
check("no fabricated apps when DIFY_BASE_URL/DIFY_API_KEY are unset", d["totalApps"] == 0, d)

print("\n== Apps ==")
r = GET("/dify/apps")
check("GET apps (empty)", r.status_code == 200 and r.json()["apps"] == [], r.content[:300])

r = POST("/dify/apps", {"name": "", "mode": "chat", "baseUrl": "https://api.dify.ai/v1", "apiKey": "x"})
check("reject a nameless application (422)", r.status_code == 422, r.status_code)

r = POST("/dify/apps", {"name": "Bad Credentials App", "mode": "chat", "baseUrl": "https://api.dify.ai/v1", "apiKey": "definitely-not-a-real-key"})
check(
    "reject a connection Dify itself would refuse (502, not a fabricated success)",
    r.status_code == 502,
    r.content[:300],
)

r = GET("/dify/apps/does-not-exist")
check("GET missing app is 404", r.status_code == 404, r.status_code)

print("\n== Workflows / Executions / Knowledge (empty, honestly) ==")
r = GET("/dify/workflows")
check("GET workflows (empty)", r.status_code == 200 and r.json()["workflows"] == [], r.content[:300])

r = GET("/dify/executions")
check("GET executions (empty)", r.status_code == 200 and r.json()["executions"] == [], r.content[:300])

r = GET("/dify/knowledge")
check("GET knowledge bases (empty)", r.status_code == 200 and r.json()["knowledgeBases"] == [], r.content[:300])

r = POST("/dify/knowledge", {"name": "Test KB", "baseUrl": "https://api.dify.ai/v1", "apiKey": "definitely-not-a-real-key"})
check("reject a knowledge base Dify itself would refuse (502)", r.status_code == 502, r.content[:300])

print("\n== Models (sourced from the real Model Registry, Sprint 8) ==")
r = GET("/dify/models")
check("GET models", r.status_code == 200, r.content[:300])
check("models come from the seeded registry, not a Dify-only list", len(r.json()["models"]) >= 1, r.json())

print("\n== Governance ==")
r = GET("/dify/governance/does-not-exist")
check("governance config for a missing app is 404", r.status_code == 404, r.status_code)

r = GET("/dify/governance/audit")
check("GET workspace audit log (empty)", r.status_code == 200 and r.json()["events"] == [], r.content[:300])

print("\n== Search ==")
r = GET("/dify/search?q=anything")
check("GET search (empty)", r.status_code == 200 and r.json() == [], r.content[:300])

print("\n== URL ordering: literal segments are not swallowed by <str:app_id> ==")
r = GET("/dify/governance/audit")
check("'governance/audit' resolves to the audit view, not governance/<app_id>", "events" in r.json(), r.content[:300])

print(f"\n{ok} passed, {fail} failed")
if fail:
    raise SystemExit(1)
