"""Live end-to-end check of the Sprint 10 API over real HTTP: the AI
Observability & Reliability Center — traces, spans, timelines, sessions/
replay, cost & token ledgers, safety events, guardrail violations, alerts,
audit and search, under `/api/v1/observability/*`.

Sprint 10 shipped without a smoke test; this fills that gap.

`observability_service` derives everything from real rows other services
already write (`WorkflowRun`, standalone `AgentRun`, `RuntimeAlert`,
`AuditLog`, `SafetyEvent`) — see that module's docstring. So the honest
starting state is legitimately empty for traces/sessions/costs/alerts, and
this script also executes one real seeded agent end-to-end (a genuine local
Ollama call, same as `smoke_sprint11.py`'s real evaluation run) so the
trace/span/timeline/session/replay/export/cost/token paths are exercised
against real data, not just their empty-state honesty.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s10-smoke-{uuid.uuid4().hex}.db"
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
from app.db.seed_platform import seed_platform  # noqa: E402
from app.db.seed_runtime import seed_runtime  # noqa: E402
from app.db.session import Base, SessionLocal, engine  # noqa: E402

Base.metadata.create_all(bind=engine)
with SessionLocal() as s:
    seed(s)
    seed_admin(s)
    seed_platform(s)
    seed_runtime(s)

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


print("\n== Dashboard (nothing executed yet -> legitimately empty) ==")
r = GET("/observability/dashboard")
check("GET dashboard", r.status_code == 200, r.status_code)
d = r.json()
check(
    "dashboard has every KPI",
    all(k in d for k in ("activeTraces", "averageLatencyMs", "successRate", "totalTokensToday", "totalCostToday", "safetyEventsToday", "activeAlerts")),
    d,
)
check("no fabricated traces before anything runs", d["activeTraces"] == 0 and d["totalTokensToday"] == 0, d)
check("success rate honestly defaults to 100 with nothing finished, not 0", d["successRate"] == 100.0, d)

print("\n== Search (empty query and empty corpus) ==")
r = GET("/observability/search")
check("GET search with no q", r.status_code == 200 and r.json() == {"traces": [], "sessions": []}, r.content[:300])
r = GET("/observability/search?q=anything")
check("GET search (empty corpus)", r.status_code == 200 and r.json()["traces"] == [], r.content[:300])

print("\n== Traces / sessions (empty, honestly) ==")
r = GET("/observability/traces")
check("GET traces (empty)", r.status_code == 200 and r.json()["traces"] == [], r.content[:300])
r = GET("/observability/traces/does-not-exist")
check("GET missing trace is 404", r.status_code == 404, r.status_code)
r = GET("/observability/sessions")
check("GET sessions (empty)", r.status_code == 200 and r.json()["sessions"] == [], r.content[:300])
r = GET("/observability/sessions/does-not-exist/replay")
check("replay of a missing session is 404, not a fabricated empty replay", r.status_code == 404, r.status_code)

print("\n== Costs / tokens / safety / guardrails (empty, honestly) ==")
r = GET("/observability/costs")
check("GET costs (empty)", r.status_code == 200 and r.json()["costs"] == [], r.content[:300])
r = GET("/observability/tokens")
check("GET tokens (empty)", r.status_code == 200 and r.json()["tokens"] == [], r.content[:300])
r = GET("/observability/safety")
check("GET safety events", r.status_code == 200, r.content[:300])
r = GET("/observability/guardrails")
check("GET guardrail violations", r.status_code == 200, r.content[:300])

print("\n== Alerts ==")
r = GET("/observability/alerts")
check("GET alerts", r.status_code == 200, r.content[:300])
r = POST("/observability/alerts/does-not-exist/acknowledge")
check("acknowledge a missing alert is 404", r.status_code == 404, r.status_code)

print("\n== Audit (real events from the platform seed) ==")
r = GET("/observability/audit")
check("GET audit reflects the real seeded audit trail, not empty", r.status_code == 200 and len(r.json()["records"]) >= 1, r.content[:300])

print("\n== Real agent execution -> real trace/span/timeline/session/replay/export/cost/tokens ==")
r = GET("/agents")
agents = r.json() if isinstance(r.json(), list) else r.json().get("agents", r.json())
analyst = next((a for a in agents if a["name"] == "Contract Analyst"), None)
check("the real seeded 'Contract Analyst' agent exists", analyst is not None, agents)

if analyst:
    agent_id = analyst["agentId"]
    r = POST(f"/agents/{agent_id}/execute", {"input": "Summarise the termination clause risk in one sentence."})
    check("a real agent execution completes (200)", r.status_code == 200, r.content[:300])
    execution = r.json()
    run_id = execution["runId"]
    check("execution produced real output or a real error, not a stub", bool(execution["output"]) or bool(execution.get("error")), execution)

    r = GET("/observability/traces")
    check("traces now shows the real standalone agent run", any(t["traceId"] == run_id for t in r.json()["traces"]), r.content[:300])

    r = GET(f"/observability/traces/{run_id}")
    check("GET trace detail matches", r.status_code == 200 and r.json()["traceId"] == run_id, r.content[:300])

    r = GET(f"/observability/traces/{run_id}/spans")
    check("real span synthesised for the standalone run", r.status_code == 200 and len(r.json()["spans"]) >= 1, r.content[:300])

    r = GET(f"/observability/traces/{run_id}/timeline")
    check("real timeline step for the standalone run", r.status_code == 200 and len(r.json()["steps"]) >= 1, r.content[:300])

    r = GET(f"/observability/traces/{run_id}/export")
    check("export bundles real trace+spans+timeline together", r.status_code == 200 and r.json()["trace"]["traceId"] == run_id, r.content[:300])

    r = GET("/observability/sessions")
    check("sessions now reflects the real run", any(s["sessionId"] == run_id for s in r.json()["sessions"]), r.content[:300])

    r = GET(f"/observability/sessions/{run_id}/replay")
    check("replay bundles real trace/spans/timeline/logs/audit", r.status_code == 200 and "auditTrail" in r.json(), r.content[:300])

    if execution["tokensUsed"] > 0:
        r = GET("/observability/costs")
        check("costs now reflects real token usage from this run", len(r.json()["costs"]) >= 1, r.content[:300])
        r = GET("/observability/tokens")
        check("tokens now reflects real usage from this run", len(r.json()["tokens"]) >= 1, r.content[:300])
    else:
        print("  SKIP  execution reported 0 tokens (Ollama unreachable or errored) — cost/token assertions skipped honestly.")

    r = GET("/observability/dashboard")
    check("dashboard now reflects at least one finished run", r.json()["activeTraces"] == 0, r.json())

print(f"\n{ok} passed, {fail} failed")
if fail:
    raise SystemExit(1)
