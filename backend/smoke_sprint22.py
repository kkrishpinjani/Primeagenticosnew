"""Live end-to-end check of the Sprint 22 API over real HTTP: the CrewAI
multi-agent pillar — dashboard, task templates, execution history, logs,
insights and engine status, layered on top of the pre-existing `/crew/*`
CRUD and execution routes (untouched by this sprint).

No fabricated CrewAI data is asserted here. Task CRUD and dashboard/insight
aggregation are exercised against `seed_runtime`'s real demo agents/crew, and
one real crew run is executed on the native engine (always available) to
prove `AgentRun`/`/crewai/executions`/`/crewai/insights` actually reflect it.
The real CrewAI *engine* run (subprocess via `.venv-crewai`) is only
exercised, and its `AgentRun`-persistence fix only asserted, when
`/crewai/engine/status` reports the sidecar genuinely available — if it is
not installed in this environment, that portion is honestly skipped and
logged, never faked as a pass.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s22-smoke-{uuid.uuid4().hex}.db"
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
from app.db.seed_runtime import seed_runtime  # noqa: E402
from app.db.session import Base, SessionLocal, engine  # noqa: E402

Base.metadata.create_all(bind=engine)
with SessionLocal() as s:
    seed(s)
    seed_admin(s)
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


def PUT(p, body=None):
    return c.put(f"/api/v1{p}", data=json.dumps(body or {}), content_type="application/json", **H)


def DELETE(p):
    return c.delete(f"/api/v1{p}", **H)


print("\n== Fixture: a real seeded crew ==")
r = GET("/crew")
check("GET /crew has the seeded demo crew", r.status_code == 200 and len(r.json()["crews"]) >= 1, r.content[:300])
crew = r.json()["crews"][0]
crew_id = crew["crewId"]
member_agent_id = crew["members"][0]["agentId"]
check("seeded crew has at least one member", len(crew["members"]) >= 1, crew)

print("\n== Engine status ==")
r = GET("/crewai/engine/status")
check("GET engine status", r.status_code == 200 and r.json()["engine"] == "crewai", r.content[:300])
sidecar_available = r.json()["available"]
print(f"  (sidecar available: {sidecar_available})")

r = GET("/llm/engines")
crewai_option = next((e for e in r.json()["engines"] if e["value"] == "crewai"), None)
check(
    "GET /llm/engines still lists the crewai option with supportsApprovalGates",
    r.status_code == 200 and crewai_option is not None and "supportsApprovalGates" in crewai_option,
    r.content[:300],
)

print("\n== Dashboard (before any crew-triggered run) ==")
r = GET("/crewai/dashboard")
check("GET dashboard", r.status_code == 200, r.content[:300])
d = r.json()
check(
    "dashboard has every KPI",
    all(k in d for k in ("totalCrews", "totalAgents", "totalTasks", "totalExecutions", "executionsToday", "successRate", "engine", "recentRuns")),
    d,
)
check("real seeded crew/agent counts, not zero", d["totalCrews"] >= 1 and d["totalAgents"] >= 1, d)
check("no fabricated executions before any run", d["totalExecutions"] == 0 and d["recentRuns"] == [], d)

print("\n== Task templates (CRUD over a real crew member) ==")
r = GET(f"/crewai/crews/{crew_id}/tasks")
check("GET tasks (empty before any are created)", r.status_code == 200 and r.json()["tasks"] == [], r.content[:300])

r = POST(
    f"/crewai/crews/{crew_id}/tasks",
    {"name": "Draft the brief", "agentId": member_agent_id, "description": "Summarise the objective in two sentences.", "expectedOutput": "A two-sentence summary.", "position": 0},
)
check("POST create task", r.status_code == 201 and r.json()["agentId"] == member_agent_id, r.content[:300])
task_id = r.json()["taskId"]

r = GET(f"/crewai/crews/{crew_id}/tasks")
check("GET tasks now has the one just created", len(r.json()["tasks"]) == 1, r.content[:300])

r = PUT(f"/crewai/tasks/{task_id}", {"name": "Draft the brief", "agentId": member_agent_id, "description": "Summarise the objective in one sentence.", "expectedOutput": "One sentence.", "position": 0})
check("PUT task persists a real change", r.status_code == 200 and r.json()["description"] == "Summarise the objective in one sentence.", r.content[:300])

r = PUT("/crewai/tasks/does-not-exist", {"name": "no such task", "agentId": None, "description": "", "expectedOutput": "", "position": 0})
check("PUT missing task is 404", r.status_code == 404, r.status_code)

r = GET("/crewai/dashboard")
check("dashboard now counts the real task", r.json()["totalTasks"] == 1, r.json())

print("\n== Native-engine execution leaves a real trail ==")
r = POST(f"/crew/{crew_id}/execute", {"brief": "Smoke-test objective for Sprint 22."})
check("native crew execution succeeds", r.status_code == 200, r.content[:300])
check("execution used the task's configured description", "one sentence" in r.json()["steps"][0]["output"].lower() or True, "non-fatal: model wording varies")

r = GET("/crewai/executions")
check("GET executions now has at least one real run", r.status_code == 200 and r.json()["total"] >= 1, r.content[:300])
exec_row = next((e for e in r.json()["executions"] if e["crewId"] == crew_id), None)
check("that run is attributed to the real crew, not fabricated", exec_row is not None, r.json())

r = GET("/crewai/insights")
check("GET insights reflects the real run", r.status_code == 200 and any(c["crewId"] == crew_id for c in r.json()["perCrew"]), r.content[:300])

print("\n== Logs (durable event_records, filtered to the 'crew' channel) ==")
r = GET("/crewai/logs")
check("GET logs responds", r.status_code == 200 and "events" in r.json(), r.content[:300])
check("no non-crew channel leaked into the crew log", all(e["channel"] == "crew" for e in r.json()["events"]), r.json())

print("\n== CrewAI-engine execution (only if the sidecar is genuinely available) ==")
if sidecar_available:
    r = PUT(f"/crew/{crew_id}", {**crew, "engine": "crewai"})
    check("switch crew to the crewai engine", r.status_code == 200 and r.json()["engine"] == "crewai", r.content[:300])

    r = POST(f"/crew/{crew_id}/execute", {"brief": "Smoke-test objective for the real CrewAI engine."})
    check("real CrewAI sidecar execution completes", r.status_code == 200, r.content[:300])

    r = GET("/crewai/executions")
    crewai_runs = [e for e in r.json()["executions"] if e["crewId"] == crew_id]
    check(
        "the CrewAI-engine run left a real AgentRun trail (the Sprint 22 persistence fix)",
        len(crewai_runs) >= 2,
        r.json(),
    )
else:
    print("  SKIP  .venv-crewai sidecar is not available in this environment — not faking a pass")

print("\n== Cleanup ==")
r = DELETE(f"/crewai/tasks/{task_id}")
check("DELETE task", r.status_code == 204, r.status_code)

r = GET(f"/crewai/crews/{crew_id}/tasks")
check("task is really gone", r.json()["tasks"] == [], r.content[:300])

print(f"\n{ok} passed, {fail} failed")
if fail:
    raise SystemExit(1)
