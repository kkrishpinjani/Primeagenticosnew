"""Live end-to-end check of the Sprint 13 API over real HTTP.

Boots Django against a throwaway SQLite database, seeds it, logs in as the
demo admin and exercises every AI FinOps & Cost Intelligence route through
the actual request cycle. Also drives a real local Ollama execution (when
available) through Prompt Studio so token/cost analytics have genuine,
non-empty data to aggregate — skipped, not faked, when no local model exists.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s13-smoke-{uuid.uuid4().hex}.db"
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
from app.db.seed_llmops import seed_llmops  # noqa: E402
from app.db.seed_platform import seed_platform  # noqa: E402
from app.db.session import Base, SessionLocal, engine  # noqa: E402

Base.metadata.create_all(bind=engine)
with SessionLocal() as s:
    seed(s)
    seed_admin(s)
    seed_platform(s)
    seed_llmops(s)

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


# --- Generate real usage so token/cost analytics have something to aggregate.
r = GET("/prompt-studio/prompts")
local_models = [m for m in GET("/llmops/models").json()["models"] if m["owner"] == "local-ollama"]
if local_models:
    r = POST(
        "/prompt-studio/prompts",
        {
            "name": "FinOps Smoke Prompt",
            "owner": "qa",
            "content": "Reply with exactly the single word: PONG",
            "role": "System",
            "category": "General",
        },
    )
    prompt_id = r.json()["promptId"]
    r = POST(
        "/prompt-studio/executions",
        {"promptId": prompt_id, "modelId": local_models[0]["modelId"], "input": ""},
    )
    check("seeded a real Prompt Studio execution", r.status_code == 201, r.content[:300])
else:
    print("  SKIP  no local Ollama models on this host — token/cost analytics will be empty but must not error")

print("\n== Dashboard ==")
r = GET("/finops/dashboard")
check("GET dashboard", r.status_code == 200, r.status_code)
d = r.json()
check(
    "dashboard has all eight KPIs",
    all(
        k in d
        for k in (
            "totalSpend",
            "monthlySpend",
            "projectedSpend",
            "tokenUsage",
            "requests",
            "activeBudgets",
            "optimizationOpportunities",
            "infrastructureCost",
        )
    ),
    d,
)

print("\n== Cost summary ==")
r = GET("/finops/summary")
check("GET summary", r.status_code == 200, r.status_code)
s = r.json()
check("summary has real fields", "totalCost" in s and "averageCostPerRequest" in s, s)

print("\n== Token usage ==")
r = GET("/finops/token-usage")
check("GET token-usage", r.status_code == 200, r.status_code)
usage = r.json()["usage"]
if local_models:
    check("real execution shows up in token usage", len(usage) >= 1, usage)
    check("cached/embedding tokens honestly zero (no such signal exists)", all(u["cachedTokens"] == 0 for u in usage))

print("\n== Model costs ==")
r = GET("/finops/model-costs")
check("GET model-costs", r.status_code == 200, r.status_code)

print("\n== Agent costs ==")
r = GET("/finops/agent-costs")
check("GET agent-costs", r.status_code == 200, r.status_code)

print("\n== Infrastructure ==")
r = GET("/finops/infrastructure")
check("GET infrastructure", r.status_code == 200, r.status_code)
check(
    "local GPU cost is honestly zero (no cloud bill)",
    all(item["cost"] == 0.0 for item in r.json()["infrastructure"]),
)

print("\n== Budgets ==")
r = POST("/finops/budgets", {"name": ""})
check("reject a nameless budget (422)", r.status_code == 422, r.status_code)

r = POST(
    "/finops/budgets",
    {"name": "Platform Monthly Budget", "owner": "finops-team", "period": "Monthly", "allocatedAmount": 500.0},
)
check("POST create budget", r.status_code == 201, r.content[:300])
budget = r.json()
bid = budget["budgetId"]
check("budget starts Healthy at $500 allocated vs real ~$0 spend", budget["status"] == "Healthy")

r = PUT(f"/finops/budgets/{bid}", {**budget, "allocatedAmount": 0.0})
check("PUT budget with $0 allocated", r.status_code == 200)
check(
    "a $0-allocated budget is honestly Healthy, not divide-by-zero (real spend is genuinely $0 for local Ollama)",
    r.json()["status"] == "Healthy",
    r.json(),
)

r = GET("/finops/budgets")
check("GET budgets", r.status_code == 200 and len(r.json()["budgets"]) >= 1)

r = GET("/finops/dashboard")
check("active budget counted in dashboard", r.json()["activeBudgets"] >= 1)

print("\n== Chargeback ==")
r = GET("/finops/chargebacks")
check("GET chargebacks", r.status_code == 200, r.status_code)

print("\n== Optimization ==")
r = GET("/finops/recommendations")
check("GET recommendations", r.status_code == 200, r.status_code)
recs = r.json()["recommendations"]
check("at least one real recommendation exists", len(recs) >= 1, recs)

print("\n== Capacity forecast ==")
r = GET("/finops/forecasts")
check("GET forecasts", r.status_code == 200, r.status_code)
forecasts = r.json()["forecasts"]
check("forecasts cover all five billing periods", len(forecasts) == 5, forecasts)

print("\n== FinOps reports ==")
r = POST("/finops/reports", {"reportType": "Not A Real Type"})
check("reject an unknown report type (422)", r.status_code == 422, r.status_code)

r = POST("/finops/reports", {"reportType": "Executive AI Spend Report"})
check("POST generate report", r.status_code == 201, r.content[:300])
report = r.json()
rpid = report["reportId"]
check("report summary is a real computed sentence", len(report["summary"]) > 20)

r = GET(f"/finops/reports/{rpid}")
check("GET report detail", r.status_code == 200 and r.json()["reportId"] == rpid)

r = GET("/finops/reports")
check("GET reports", r.status_code == 200 and len(r.json()["reports"]) >= 1)

print("\n== Cleanup ==")
r = DELETE(f"/finops/budgets/{bid}")
check("DELETE budget", r.status_code == 204)

print("\n== Permissions ==")
r = c.post(
    "/api/v1/auth/login",
    data=json.dumps({"email": "viewer@primeagentic.ai", "password": "Prime@123"}),
    content_type="application/json",
)
assert r.status_code == 200, r.content[:300]
VH = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['accessToken']}"}
r = c.get("/api/v1/finops/budgets", **VH)
check("viewer can read budgets", r.status_code == 200, r.status_code)
r = c.post(
    "/api/v1/finops/budgets",
    data=json.dumps({"name": "Should Not Exist"}),
    content_type="application/json",
    **VH,
)
check("viewer cannot create a budget (403)", r.status_code == 403, r.status_code)

print("\n== Sprint 1-12 regression ==")
for p in [
    "/dashboard/overview",
    "/agents",
    "/tools",
    "/workflows",
    "/knowledge",
    "/runtime/dashboard",
    "/admin/dashboard",
    "/integrations/dashboard",
    "/llmops/dashboard",
    "/prompt-studio/dashboard",
    "/governance/dashboard",
    "/marketplace",
    "/mcp/servers",
    "/approvals",
    "/crew",
]:
    status_code = GET(p).status_code
    check(f"GET {p}", status_code == 200, status_code)

print(f"\n{'=' * 54}\n  PASSED {ok}   FAILED {fail}\n{'=' * 54}")

if fail:
    raise SystemExit(1)
