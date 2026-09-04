"""Live end-to-end check of the Sprint 23 API over real HTTP: the DSPy
programmatic-LM pillar — program/signature/dataset CRUD, dashboard, insights,
logs and engine status, plus real execute/evaluate/optimize calls against the
`.venv-dspy` sidecar.

No fabricated DSPy data is asserted here. Program/dataset CRUD is exercised
against freshly-created rows. The real DSPy *engine* run (subprocess via
`.venv-dspy`) is only exercised, and its persistence asserted, when
`/dspy/engine/status` reports the sidecar genuinely available — if it is not
installed in this environment, that portion is honestly skipped and logged,
never faked as a pass. Same precedent as `smoke_sprint22.py`.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s23-smoke-{uuid.uuid4().hex}.db"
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
from app.db.session import Base, SessionLocal, engine  # noqa: E402

Base.metadata.create_all(bind=engine)
with SessionLocal() as s:
    seed(s)
    seed_admin(s)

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


print("\n== Engine status ==")
r = GET("/dspy/engine/status")
check("GET engine status", r.status_code == 200 and r.json()["engine"] == "dspy", r.content[:300])
sidecar_available = r.json()["available"]
print(f"  (sidecar available: {sidecar_available})")

print("\n== Dashboard (before anything is created) ==")
r = GET("/dspy/dashboard")
check("GET dashboard", r.status_code == 200, r.content[:300])
d = r.json()
check(
    "dashboard has every KPI",
    all(k in d for k in ("totalPrograms", "totalDatasets", "totalExecutions", "successRate", "engine", "recentExecutions")),
    d,
)
check("no fabricated data before anything is created", d["totalPrograms"] == 0 and d["totalExecutions"] == 0, d)

print("\n== Program CRUD (real signature) ==")
program_payload = {
    "name": "Smoke Test QA",
    "description": "Answers geography questions",
    "moduleType": "Predict",
    "llmProvider": "ollama",
    "llmModel": "qwen2.5:7b",
    "temperature": 0.0,
    "maxTokens": 200,
    "signature": {
        "name": "QA",
        "instructions": "Answer geography questions with a single word.",
        "inputFields": [{"name": "question", "description": "the question", "type": "str"}],
        "outputFields": [{"name": "answer", "description": "one-word answer", "type": "str"}],
    },
}
r = POST("/dspy/programs", program_payload)
check("POST create program", r.status_code == 201 and r.json()["name"] == "Smoke Test QA", r.content[:300])
program = r.json()
program_id = program["programId"]
check("program got a real signature back", program["signature"]["inputFields"][0]["name"] == "question", program)

r = GET("/dspy/programs")
check("GET programs lists it", any(p["programId"] == program_id for p in r.json()["programs"]), r.content[:300])

r = GET(f"/dspy/programs/{program_id}")
check("GET program detail", r.status_code == 200 and r.json()["programId"] == program_id, r.content[:300])

updated_payload = {**program_payload, "description": "Updated description"}
r = PUT(f"/dspy/programs/{program_id}", updated_payload)
check("PUT program persists a real change", r.status_code == 200 and r.json()["description"] == "Updated description", r.content[:300])

r = GET("/dspy/dashboard")
check("dashboard now counts the real program", r.json()["totalPrograms"] == 1 and r.json()["totalSignatures"] == 1, r.json())

print("\n== Dataset CRUD ==")
dataset_payload = {
    "name": "Smoke Test Geography",
    "description": "Capitals",
    "kind": "train",
    "examples": [
        {"inputs": {"question": "What is the capital of France?"}, "outputs": {"answer": "Paris"}},
        {"inputs": {"question": "What is the capital of Japan?"}, "outputs": {"answer": "Tokyo"}},
        {"inputs": {"question": "What is the capital of Egypt?"}, "outputs": {"answer": "Cairo"}},
    ],
}
r = POST("/dspy/datasets", dataset_payload)
check("POST create dataset", r.status_code == 201 and r.json()["exampleCount"] == 3, r.content[:300])
dataset_id = r.json()["datasetId"]

r = GET("/dspy/datasets")
check("GET datasets lists it", any(d["datasetId"] == dataset_id for d in r.json()["datasets"]), r.content[:300])

print("\n== Real DSPy execution/evaluation/optimization (only if the sidecar is genuinely available) ==")
if sidecar_available:
    r = POST(f"/dspy/programs/{program_id}/execute", {"inputs": {"question": "What is the capital of Germany?"}})
    check("real DSPy execution succeeds", r.status_code == 200 and r.json()["success"], r.content[:500])
    check("execution produced a real trace", len(r.json()["trace"]) > 0, r.json())

    r = GET("/dspy/executions")
    check("GET executions now has at least one real run", r.status_code == 200 and r.json()["total"] >= 1, r.content[:300])

    r = GET(f"/dspy/programs/{program_id}/executions")
    check("per-program executions reflects the real run", r.json()["total"] >= 1, r.content[:300])

    r = POST(f"/dspy/programs/{program_id}/evaluate", {"datasetId": dataset_id, "metric": "exact_match"})
    check("real DSPy evaluation succeeds", r.status_code == 200 and r.json()["status"] == "Completed", r.content[:500])
    check("evaluation scored real examples", r.json()["totalExamples"] == 3, r.json())

    r = POST(f"/dspy/programs/{program_id}/optimize", {"datasetId": dataset_id, "optimizer": "BootstrapFewShot", "metric": "exact_match", "maxDemos": 2})
    check("real DSPy optimization succeeds", r.status_code == 200 and r.json()["status"] == "Completed", r.content[:500])
    optimized_score = r.json()["optimizedScore"]

    r = GET(f"/dspy/programs/{program_id}")
    check("program version bumped after a successful compile", r.json()["version"] == 2, r.json())
    check("program now carries a compiled optimizer", r.json()["compiledOptimizer"] == "BootstrapFewShot", r.json())

    r = GET("/dspy/insights")
    check("GET insights reflects the real program", any(p["programId"] == program_id for p in r.json()["perProgram"]), r.content[:300])

    r = GET("/dspy/logs")
    check("GET logs responds with only the dspy channel", r.status_code == 200 and all(e["channel"] == "dspy" for e in r.json()["events"]), r.content[:300])
    check("logs recorded real activity", len(r.json()["events"]) >= 3, r.json())
else:
    print("  SKIP  .venv-dspy sidecar is not available in this environment — not faking a pass")

print("\n== Cleanup ==")
r = DELETE(f"/dspy/datasets/{dataset_id}")
check("DELETE dataset", r.status_code == 204, r.status_code)

r = DELETE(f"/dspy/programs/{program_id}")
check("DELETE program", r.status_code == 204, r.status_code)

r = GET("/dspy/programs")
check("program is really gone", not any(p["programId"] == program_id for p in r.json()["programs"]), r.content[:300])

print(f"\n{ok} passed, {fail} failed")
if fail:
    raise SystemExit(1)
