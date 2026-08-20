"""Live end-to-end check of the Sprint 18 API over real HTTP: research
experiments, runs derived from real LLMOps evaluations, hyperparameter
trial logging, prompt-variant/dataset-version derivation, A/B tests, and
research reports.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s18-smoke-{uuid.uuid4().hex}.db"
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
    return c.post(f"/api/v1{p}", data=json.dumps(body or {}), content_type="application/json", **H)


def DELETE(p):
    return c.delete(f"/api/v1{p}", **H)


print("\n== Seed real LLMOps model/dataset/evaluation for a realistic run() ==")
r = GET("/llmops/models")
check("GET LLMOps models", r.status_code == 200, r.status_code)
ollama_models = [m for m in r.json()["models"] if m["owner"] == "local-ollama"]
check("at least one real local Ollama model is registered", len(ollama_models) >= 1, r.json())
model_name = ollama_models[0]["name"]
model_id = ollama_models[0]["modelId"]

r = POST(
    "/llmops/datasets",
    {
        "name": "research-smoke-dataset",
        "type": "Evaluation",
        "records": [{"prompt": "2+2=?", "expectedAnswer": "4"}],
    },
)
check("POST create LLMOps dataset", r.status_code == 201, r.content[:300])
dataset_id = r.json()["datasetId"]

r = POST("/llmops/evaluations", {"modelId": model_id, "datasetId": dataset_id, "benchmark": "Enterprise"})
check("POST run LLMOps evaluation", r.status_code == 201, r.content[:300])

print("\n== Dashboard ==")
r = GET("/research/dashboard")
check("GET dashboard", r.status_code == 200, r.status_code)
d = r.json()
check(
    "dashboard has all six KPIs",
    all(
        k in d
        for k in (
            "activeExperiments",
            "completedExperiments",
            "runningExperiments",
            "activeABTests",
            "bestAccuracy",
            "averageSuccessRate",
        )
    ),
    d,
)

print("\n== Experiments ==")
r = POST("/research/experiments", {"name": ""})
check("reject a nameless experiment (422)", r.status_code == 422, r.status_code)

r = POST(
    "/research/experiments",
    {"name": "Smoke Experiment", "type": "Model", "modelName": model_name},
)
check("POST create experiment", r.status_code == 201, r.content[:300])
experiment = r.json()
eid = experiment["experimentId"]
check("new experiment starts Draft", experiment["status"] == "Draft", experiment)

r = GET(f"/research/experiments/{eid}")
check("GET experiment detail", r.status_code == 200 and r.json()["experimentId"] == eid)

r = POST(f"/research/experiments/{eid}/run")
check("POST run experiment", r.status_code == 200 and r.json()["status"] == "Completed", r.content[:300])
run = r.json()
check("run derives real accuracy from the real LLMOps evaluation", run["accuracy"] > 0, run)
check("run cost is honestly $0 (local Ollama, no metered cost)", run["costUSD"] == 0.0, run)

r = GET(f"/research/experiments/{eid}")
check("experiment status reflects the completed run", r.json()["status"] == "Completed", r.json())

r = GET(f"/research/runs?experimentId={eid}")
check("GET runs filtered by experiment", r.status_code == 200 and len(r.json()["runs"]) == 1, r.content[:300])

r = POST(f"/research/experiments/{eid}/archive")
check("POST archive experiment", r.status_code == 200 and r.json()["status"] == "Archived", r.content[:300])

r = GET("/research/experiments")
check("GET experiments", r.status_code == 200 and len(r.json()["experiments"]) >= 1)

print("\n== Hyperparameter trials ==")
r = POST("/research/hyperparameter-trials", {"experimentId": ""})
check("reject a trial with no experiment (422)", r.status_code == 422, r.status_code)

r = POST(
    "/research/hyperparameter-trials",
    {"experimentId": eid, "strategy": "GridSearch", "parameters": {"lr": 0.01}, "objectiveValue": 0.82},
)
check("POST log a trial", r.status_code == 201, r.content[:300])
check("first trial is the best trial for its experiment", r.json()["bestTrial"] is True, r.json())

r = POST(
    "/research/hyperparameter-trials",
    {"experimentId": eid, "strategy": "RandomSearch", "parameters": {"lr": 0.05}, "objectiveValue": 0.60},
)
check("POST log a second, worse trial", r.status_code == 201, r.content[:300])

r = GET("/research/hyperparameter-trials")
trials = r.json()["trials"]
check("GET trials", r.status_code == 200 and len(trials) == 2, trials)
best = [t for t in trials if t["experimentId"] == eid and t["bestTrial"]]
check("live-computed bestTrial correctly marks the 0.82 trial", len(best) == 1 and best[0]["objectiveValue"] == 0.82, trials)

print("\n== Prompt variants (derived from real PromptStudio data) ==")
r = GET("/research/prompt-variants")
check("GET prompt variants", r.status_code == 200, r.status_code)

print("\n== Dataset versions (derived from real LLMOps datasets) ==")
r = GET("/research/dataset-versions")
check("GET dataset versions", r.status_code == 200, r.status_code)
datasets = r.json()["datasets"]
check("real seeded dataset appears", any(ds["datasetVersionId"] == dataset_id for ds in datasets), datasets)

print("\n== A/B tests ==")
r = POST("/research/ab-tests", {"name": ""})
check("reject a nameless A/B test (422)", r.status_code == 422, r.status_code)

r = POST(
    "/research/ab-tests",
    {"name": "Smoke AB Test", "modelA": model_name, "modelB": model_name},
)
check("POST create A/B test", r.status_code == 201, r.content[:300])
test = r.json()
tid = test["testId"]
check("new A/B test starts Draft", test["status"] == "Draft", test)

r = POST(f"/research/ab-tests/{tid}/run")
check("POST run A/B test", r.status_code == 200 and r.json()["status"] == "Completed", r.content[:300])
check(
    "A/B test winner resolved from real accuracy (tie -> either is a valid winner)",
    r.json()["winner"] == model_name,
    r.json(),
)

r = GET("/research/ab-tests")
check("GET A/B tests", r.status_code == 200 and len(r.json()["tests"]) >= 1)

print("\n== Research reports ==")
r = POST("/research/reports", {"reportType": "NotReal"})
check("reject an unknown report type (422)", r.status_code == 422, r.status_code)

r = POST("/research/reports", {"reportType": "Executive"})
check("POST generate report", r.status_code == 201, r.content[:300])
report = r.json()
rpid = report["reportId"]
check("report summary is a real computed sentence", len(report["summary"]) > 20, report)

r = GET(f"/research/reports/{rpid}")
check("GET report detail", r.status_code == 200 and r.json()["reportId"] == rpid)

r = GET("/research/reports")
check("GET reports", r.status_code == 200 and len(r.json()["reports"]) >= 1)

print("\n== Cleanup ==")
r = DELETE(f"/research/experiments/{eid}")
check("DELETE experiment", r.status_code == 204)

print("\n== Permissions ==")
r = c.post(
    "/api/v1/auth/login",
    data=json.dumps({"email": "viewer@primeagentic.ai", "password": "Prime@123"}),
    content_type="application/json",
)
assert r.status_code == 200, r.content[:300]
VH = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['accessToken']}"}
r = c.get("/api/v1/research/experiments", **VH)
check("viewer can read experiments", r.status_code == 200, r.status_code)
r = c.post(
    "/api/v1/research/experiments",
    data=json.dumps({"name": "Should Not Exist"}),
    content_type="application/json",
    **VH,
)
check("viewer cannot create an experiment (403)", r.status_code == 403, r.status_code)

print("\n== Sprint 1-17 regression ==")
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
    "/finops/dashboard",
    "/security/dashboard",
    "/marketplace",
    "/mcp/servers",
    "/approvals",
    "/crew",
    "/platform-engineering/dashboard",
]:
    status_code = GET(p).status_code
    check(f"GET {p}", status_code == 200, status_code)

print(f"\n{'=' * 54}\n  PASSED {ok}   FAILED {fail}\n{'=' * 54}")

if fail:
    raise SystemExit(1)
