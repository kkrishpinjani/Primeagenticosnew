"""Live end-to-end check of the Sprint 8 API over real HTTP.

Boots Django against a throwaway SQLite database, seeds it, logs in as the demo
admin and exercises every LLMOps route through the actual request cycle:
authentication, permissions, views, services, database.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s8-smoke-{uuid.uuid4().hex}.db"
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
from app.models.agent import public_id  # noqa: E402
from app.models.llmops import AIModel, Dataset, GPUResource  # noqa: E402

Base.metadata.create_all(bind=engine)
with SessionLocal() as s:
    seed(s)
    seed_admin(s)
    seed_platform(s)
    # Best-effort real detection (Ollama tags, nvidia-smi) — may register
    # nothing on a CI runner with neither, which is fine: the fixtures below
    # are what the assertions actually depend on, deliberately independent of
    # whatever this machine happens to have.
    seed_llmops(s)
    s.add(
        AIModel(
            model_id="model_fixture_llama",
            name="Fixture Llama 3.1 70B Instruct",
            provider="Meta",
            family="Llama",
            type="Foundation",
            version="3.1",
            description="Deterministic fixture for the smoke suite.",
            context_window=128_000,
            parameter_count="70B",
            license="Llama 3.1 Community License",
            owner="smoke-fixture",
            tags=["fixture"],
        )
    )
    s.add(
        Dataset(
            dataset_id="ds_fixture_eval",
            name="Fixture Eval Set",
            type="Evaluation",
            version="1.0.0",
            record_count=100,
            size_mb=1.0,
            owner="smoke-fixture",
        )
    )
    for gpu_name, vendor, memory_gb in [
        ("Fixture GPU A", "NVIDIA", 80.0),
        ("Fixture GPU B", "NVIDIA", 80.0),
        ("Fixture GPU C", "NVIDIA", 40.0),
        ("Fixture GPU D", "AMD", 192.0),
    ]:
        s.add(GPUResource(gpu_id=public_id("gpu"), name=gpu_name, vendor=vendor, memory_gb=memory_gb))
    s.commit()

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


print("\n== Dashboard ==")
r = GET("/llmops/dashboard")
d = r.json()
check("GET /llmops/dashboard", r.status_code == 200, r.content[:200])
for k in [
    "registeredModels",
    "activeDeployments",
    "runningExperiments",
    "datasets",
    "promptTemplates",
    "evaluations",
]:
    check(f"  dashboard.{k}", k in d)
check("  fixture model counted", d["registeredModels"] >= 1, d["registeredModels"])
check("  fixture dataset counted", d["datasets"] >= 1, d["datasets"])

print("\n== Model registry ==")
r = GET("/llmops/models")
models = r.json()["models"]
check("GET models", r.status_code == 200 and len(models) >= 1, len(models))
llama = next(m for m in models if m["name"] == "Fixture Llama 3.1 70B Instruct")
check("  parameter count seeded", llama["parameterCount"] == "70B")

r = POST(
    "/llmops/models",
    {
        "name": "Smoke Test Model",
        "provider": "Custom",
        "family": "Custom",
        "type": "Foundation",
        "version": "0.1.0",
        "contextWindow": 4096,
        "parameterCount": "7B",
        "license": "MIT",
        "owner": "smoke-suite",
        "tags": ["smoke"],
    },
)
check("POST register model", r.status_code == 201, r.content[:200])
mid = r.json()["modelId"]

r = PUT(f"/llmops/models/{mid}", {"name": "Smoke Test Model v2", "contextWindow": 8192})
check("PUT update model", r.status_code == 200 and r.json()["name"] == "Smoke Test Model v2")

print("\n== Datasets ==")
r = GET("/llmops/datasets")
datasets = r.json()["datasets"]
check("GET datasets", r.status_code == 200 and len(datasets) >= 1, len(datasets))

r = POST(
    "/llmops/datasets",
    {"name": "Smoke Dataset", "type": "Training", "version": "1.0.0", "recordCount": 100, "sizeMB": 1.2, "owner": "smoke"},
)
check("POST upload dataset", r.status_code == 201, r.content[:200])
did = r.json()["datasetId"]

print("\n== Deployments (real GPU admission control) ==")
r = POST("/llmops/deployments", {"modelId": mid, "target": "vLLM", "replicas": 1})
check("POST deploy", r.status_code == 201, r.content[:200])
depl = r.json()
check("  deployment is Running", depl["status"] == "Running", depl["status"])
check("  endpoint generated", depl["endpoint"].startswith("https://"), depl["endpoint"])
check("  GPU memory reserved", depl["gpuMemoryGb"] > 0, depl["gpuMemoryGb"])
did_deployment = depl["deploymentId"]

r = GET("/llmops/gpus")
gpus = r.json()["resources"]
check("GET gpus", r.status_code == 200 and len(gpus) >= 4, len(gpus))
check(
    "  a GPU shows real allocation from the deployment above",
    any(g["utilizationPercent"] > 0 for g in gpus),
    gpus,
)

# Try to deploy the maximum allowed replica count onto a fresh target — no
# single GPU in the demo fleet (max 192 GB) can hold 64 replicas of even a 7B
# model's estimated footprint, so this must be refused honestly.
r = POST("/llmops/deployments", {"modelId": mid, "target": "Kubernetes", "replicas": 64})
check("POST deploy without capacity is refused (409)", r.status_code == 409, r.status_code)

r = POST(f"/llmops/deployments/{did_deployment}/restart")
check("POST restart", r.status_code == 200 and r.json()["status"] == "Running")

r = POST(f"/llmops/deployments/{did_deployment}/stop")
check("POST stop releases GPU", r.status_code == 200 and r.json()["gpuMemoryGb"] == 0)

r = GET("/llmops/gpus")
gpus_after_stop = r.json()["resources"]
check(
    "  GPU allocation released after stop",
    sum(g["utilizationPercent"] for g in gpus_after_stop) < sum(g["utilizationPercent"] for g in gpus),
)

r = DELETE(f"/llmops/deployments/{did_deployment}")
check("DELETE deployment", r.status_code == 204)

print("\n== Model deletion is blocked while deployed ==")
r = POST("/llmops/deployments", {"modelId": mid, "target": "Ollama", "replicas": 1})
blocking_deployment_id = r.json()["deploymentId"]
r = DELETE(f"/llmops/models/{mid}")
check("DELETE model with active deployment refused (409)", r.status_code == 409, r.status_code)
POST(f"/llmops/deployments/{blocking_deployment_id}/stop")
DELETE(f"/llmops/deployments/{blocking_deployment_id}")
r = DELETE(f"/llmops/models/{mid}")
check("DELETE model succeeds once deployment is gone", r.status_code == 204, r.status_code)

print("\n== Experiments ==")
model_for_exp = models[0]["modelId"]
r = POST(
    "/llmops/experiments",
    {"name": "Smoke Experiment", "modelId": model_for_exp, "datasetId": did},
)
check("POST create experiment", r.status_code == 201, r.content[:200])
eid = r.json()["experimentId"]
check("  status Running", r.json()["status"] == "Running")

r = POST("/llmops/experiments", {"name": "Bad Experiment", "modelId": model_for_exp, "datasetId": "ds_missing"})
check("POST experiment with unknown dataset is refused (404)", r.status_code == 404, r.status_code)

r = POST(f"/llmops/experiments/{eid}/stop")
check("POST stop experiment -> Failed", r.status_code == 200 and r.json()["status"] == "Failed")

r = POST(f"/llmops/experiments/{eid}/stop")
check("POST stop an already-stopped experiment is refused (409)", r.status_code == 409, r.status_code)

print("\n== Prompt versioning ==")
r = POST(
    "/llmops/prompts",
    {"name": "Smoke Prompt", "description": "Smoke test template", "owner": "smoke", "tags": ["smoke"]},
)
check("POST create prompt template", r.status_code == 201, r.content[:200])
tid = r.json()["templateId"]

r = GET(f"/llmops/prompts/{tid}/versions")
check("GET versions — a first 1.0.0 version was seeded on create", r.status_code == 200 and len(r.json()["versions"]) == 1)

r = POST(f"/llmops/prompts/{tid}/versions", {"version": "1.1.0", "prompt": "Updated prompt body", "approved": True})
check("POST create version", r.status_code == 201, r.content[:200])
r = GET(f"/llmops/prompts/{tid}/versions")
check("  now two versions", len(r.json()["versions"]) == 2, len(r.json()["versions"]))

print("\n== Evaluation (real, Ollama-backed) ==")
# Refusal paths need no live Ollama: `model_for_exp` is the fixture Llama,
# owner 'smoke-fixture' — not reachable through any local inference server.
r = POST("/llmops/evaluations", {"modelId": model_for_exp, "datasetId": did, "benchmark": "X"})
check(
    "POST evaluate a model with no reachable endpoint is refused (422)",
    r.status_code == 422, r.status_code,
)

# The happy path needs an actual local Ollama model — whatever seed_llmops()
# found on this host (owner 'local-ollama'). On a runner with no Ollama, that
# list is empty and the assertions below are skipped rather than faked.
local_ollama_models = [m for m in GET("/llmops/models").json()["models"] if m["owner"] == "local-ollama"]

if local_ollama_models:
    ollama_model_id = local_ollama_models[0]["modelId"]

    r = POST("/llmops/datasets", {"name": "Empty Fixture Dataset", "type": "Evaluation", "owner": "smoke"})
    empty_dataset_id = r.json()["datasetId"]
    r = POST("/llmops/evaluations", {"modelId": ollama_model_id, "datasetId": empty_dataset_id, "benchmark": "X"})
    check(
        "POST evaluate a dataset with no records is refused (422)",
        r.status_code == 422, r.status_code,
    )

    r = POST(
        "/llmops/datasets",
        {
            "name": "Fixture QA Dataset",
            "type": "Evaluation",
            "owner": "smoke",
            "records": [
                {"prompt": "Reply with exactly the single word: PONG", "expectedAnswer": "PONG"}
            ],
        },
    )
    check("  record count derived from real records", r.json()["recordCount"] == 1, r.json()["recordCount"])
    qa_dataset_id = r.json()["datasetId"]

    r = POST(
        "/llmops/evaluations",
        {"modelId": ollama_model_id, "datasetId": qa_dataset_id, "benchmark": "Enterprise QA"},
    )
    check("POST run a real evaluation against live Ollama", r.status_code == 201, r.content[:300])
    if r.status_code == 201:
        result = r.json()
        check("  accuracy in range", 0 <= result["accuracy"] <= 100, result["accuracy"])
        check("  latency is a real measured duration", result["latencyMs"] > 0, result["latencyMs"])
        check("  cost is genuinely zero for local Ollama", result["costPer1KTokens"] == 0.0)
        check(
            "  records evaluated matches the dataset's real record count",
            result["recordsEvaluated"] == 1, result["recordsEvaluated"],
        )

        r = GET("/llmops/benchmarks")
        benchmarks = r.json()["benchmarks"]
        check("GET benchmarks", r.status_code == 200 and len(benchmarks) >= 1, len(benchmarks))
        check(
            "  leaderboard reflects the real run just made",
            any(
                b["benchmark"] == "Enterprise QA" and b["modelId"] == ollama_model_id
                for b in benchmarks
            ),
        )
else:
    print("  SKIP  no local Ollama model detected on this host — happy-path evaluation assertions skipped")

print("\n== Permissions ==")
r = c.post(
    "/api/v1/auth/login",
    data=json.dumps({"email": "viewer@primeagentic.ai", "password": "Prime@123"}),
    content_type="application/json",
)
assert r.status_code == 200, r.content[:300]
VH = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['accessToken']}"}
r = c.get("/api/v1/llmops/models", **VH)
check("viewer can read the registry", r.status_code == 200, r.status_code)
r = c.post(
    "/api/v1/llmops/models",
    data=json.dumps({"name": "Should Not Exist"}),
    content_type="application/json",
    **VH,
)
check("viewer cannot register a model (403)", r.status_code == 403, r.status_code)

print("\n== Sprint 1-7 regression ==")
for p in [
    "/dashboard/overview",
    "/agents",
    "/tools",
    "/workflows",
    "/knowledge",
    "/runtime/dashboard",
    "/admin/dashboard",
    "/integrations/dashboard",
    "/integrations/mcp/servers",
    "/marketplace",
    "/mcp/servers",
    "/approvals",
    "/crew",
]:
    status_code = GET(p).status_code
    check(f"GET {p}", status_code == 200, status_code)

print(f"\n{'=' * 54}\n  PASSED {ok}   FAILED {fail}\n{'=' * 54}")
raise SystemExit(1 if fail else 0)
