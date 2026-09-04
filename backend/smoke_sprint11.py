"""Live end-to-end check of the Sprint 11 API over real HTTP: the AI
Evaluation & Benchmarking Center — datasets, runs, benchmarks, experiments,
scorecards, leaderboard, reports and search, under `/api/v1/eval-center/*`.

Sprint 11 shipped without a smoke test (unlike every neighboring sprint);
this fills that gap using the same real-seed-and-real-HTTP pattern as
`smoke_sprint19/20/21.py`.

`eval_runner_service.execute()` performs a genuinely real evaluation run
against this host's local Ollama server — no mocked model, no fabricated
score (see that module's docstring). If a model synced from local Ollama is
actually registered (checked live, not assumed), this script runs one real
case through it end-to-end and asserts the resulting scorecard/report/
leaderboard reflect that real run. If no such model is available, that one
section is skipped with a clear message rather than faked — every other
check here (validation, 404s, empty-state honesty) runs regardless.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s11-smoke-{uuid.uuid4().hex}.db"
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


def PUT(p, body=None):
    return c.put(f"/api/v1{p}", data=json.dumps(body or {}), content_type="application/json", **H)


def DELETE(p):
    return c.delete(f"/api/v1{p}", **H)


print("\n== Dashboard (nothing run yet -> legitimately empty) ==")
r = GET("/eval-center/dashboard")
check("GET dashboard", r.status_code == 200, r.status_code)
d = r.json()
check(
    "dashboard has every KPI",
    all(k in d for k in ("activeRuns", "datasets", "experiments", "averageScore", "regressionAlerts", "benchmarkCoverage")),
    d,
)
check("no fabricated runs before anything happens", d["activeRuns"] == 0 and d["datasets"] == 0, d)

print("\n== Search (empty query and empty corpus) ==")
r = GET("/eval-center/search")
check("GET search with no q", r.status_code == 200 and r.json() == {"datasets": [], "runs": []}, r.content[:300])
r = GET("/eval-center/search?q=anything")
check("GET search (empty corpus)", r.status_code == 200 and r.json()["datasets"] == [], r.content[:300])

print("\n== Datasets ==")
r = GET("/eval-center/datasets")
check("GET datasets (empty)", r.status_code == 200 and r.json()["datasets"] == [], r.content[:300])

r = POST("/eval-center/datasets", {"name": ""})
check("reject a nameless dataset (422)", r.status_code == 422, r.status_code)

r = POST(
    "/eval-center/datasets",
    {
        "name": "Smoke Test Dataset",
        "domain": "General",
        "cases": [{"input": "What is 2+2?", "expectedOutput": "4", "referenceAnswer": "4"}],
    },
)
check("create a dataset with one real case (201)", r.status_code == 201, r.content[:300])
dataset = r.json()
dataset_id = dataset["datasetId"]
check("totalCases matches the real case count, not a guess", dataset["totalCases"] == 1, dataset)

r = GET(f"/eval-center/datasets/{dataset_id}")
check("GET dataset detail", r.status_code == 200 and r.json()["name"] == "Smoke Test Dataset", r.content[:300])

r = PUT(f"/eval-center/datasets/{dataset_id}", {"description": "Updated by smoke test"})
check("PUT dataset persists a real change", r.status_code == 200 and r.json()["description"] == "Updated by smoke test", r.content[:300])

r = GET("/eval-center/datasets")
check("dataset list now has the real dataset", len(r.json()["datasets"]) == 1, r.content[:300])

print("\n== Runs: validation and honest rejection ==")
r = POST("/eval-center/runs", {})
check("reject a run with no dataset (422)", r.status_code == 422, r.status_code)

r = POST("/eval-center/runs", {"datasetId": "does-not-exist"})
check("reject a run against a missing dataset (404)", r.status_code == 404, r.content[:300])

r = POST("/eval-center/datasets", {"name": "Empty Dataset"})
empty_dataset_id = r.json()["datasetId"]
r = POST("/eval-center/runs", {"datasetId": empty_dataset_id, "model": "anything"})
check("reject a run against a dataset with no cases (422, not fabricated)", r.status_code == 422, r.content[:300])

r = POST("/eval-center/runs", {"datasetId": dataset_id, "model": "does-not-exist"})
check("reject a run against an unknown model (404)", r.status_code == 404, r.content[:300])

print("\n== Benchmarks (lazily seeded standard suites) ==")
r = GET("/eval-center/benchmarks")
check("GET benchmarks (real standard suites, not empty)", r.status_code == 200 and len(r.json()["benchmarks"]) >= 13, r.content[:300])
benchmark_id = r.json()["benchmarks"][0]["benchmarkId"]
r = GET(f"/eval-center/benchmarks/{benchmark_id}/results")
check("GET benchmark results (no runs targeted it yet -> empty)", r.status_code == 200 and r.json()["results"] == [], r.content[:300])

print("\n== Experiments / Scorecards / Leaderboard / Reports (empty, honestly) ==")
r = GET("/eval-center/experiments")
check("GET experiments (empty)", r.status_code == 200 and r.json()["experiments"] == [], r.content[:300])
r = GET("/eval-center/scorecards")
check("GET scorecards (empty)", r.status_code == 200 and r.json()["scorecards"] == [], r.content[:300])
r = GET("/eval-center/leaderboard")
check("GET leaderboard (empty)", r.status_code == 200 and r.json()["entries"] == [], r.content[:300])
r = GET("/eval-center/reports")
check("GET reports (empty)", r.status_code == 200 and r.json()["reports"] == [], r.content[:300])

print("\n== Real evaluation run (only if a local-Ollama model is actually registered) ==")
models = GET("/llmops/models").json() if GET("/llmops/models").status_code == 200 else {"models": []}
local_model = next((m for m in models.get("models", []) if m.get("owner") == "local-ollama"), None)

if not local_model:
    print("  SKIP  no local-ollama model registered on this host — cannot run a real evaluation here.")
else:
    model_id = local_model["modelId"]
    r = POST("/eval-center/runs", {"datasetId": dataset_id, "model": model_id, "name": "Smoke Run"})
    check("a real run against a real local model completes synchronously (201)", r.status_code == 201, r.content[:300])
    run = r.json()
    run_id = run["runId"]
    check("run finished Completed or Failed, never left Running", run["status"] in ("Completed", "Failed"), run)

    if run["status"] == "Completed":
        r = GET(f"/eval-center/runs/{run_id}")
        check("GET run detail matches", r.status_code == 200 and r.json()["runId"] == run_id, r.content[:300])

        r = GET(f"/eval-center/runs/{run_id}/scorecard")
        check("a real scorecard was written for this run", r.status_code == 200, r.content[:300])

        r = POST(f"/eval-center/runs/{run_id}/cancel")
        check("cancelling an already-finished run is rejected honestly (422)", r.status_code == 422, r.content[:300])

        r = GET("/eval-center/experiments")
        check("experiments now reflects the real run", len(r.json()["experiments"]) >= 1, r.content[:300])

        r = GET("/eval-center/leaderboard")
        check("leaderboard now has a real entry", len(r.json()["entries"]) >= 1, r.content[:300])

        r = GET("/eval-center/reports")
        reports = r.json()["reports"]
        check("a real report was generated", len(reports) >= 1, r.content[:300])
        if reports:
            report_id = reports[0]["reportId"]
            r = GET(f"/eval-center/reports/{report_id}")
            check("GET report detail", r.status_code == 200, r.content[:300])
            r = GET(f"/eval-center/reports/{report_id}/export")
            check("GET report export includes the real scorecard", r.status_code == 200 and r.json().get("scorecard") is not None, r.content[:300])

print("\n== Cleanup ==")
r = DELETE(f"/eval-center/datasets/{dataset_id}")
check("DELETE dataset", r.status_code == 204, r.status_code)
r = GET(f"/eval-center/datasets/{dataset_id}")
check("deleted dataset now 404s", r.status_code == 404, r.status_code)

print(f"\n{ok} passed, {fail} failed")
if fail:
    raise SystemExit(1)
