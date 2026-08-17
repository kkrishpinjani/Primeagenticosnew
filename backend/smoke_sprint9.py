"""Live end-to-end check of the Sprint 9 API over real HTTP.

Boots Django against a throwaway SQLite database, seeds it, logs in as the
demo admin and exercises every Prompt Engineering Studio route through the
actual request cycle: authentication, permissions, views, services,
database. Execution/testing/optimization additionally make real calls to
this host's local Ollama server when one is available — see the "happy
path" sections below, which are skipped (not faked) when it isn't.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s9-smoke-{uuid.uuid4().hex}.db"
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
    # Best-effort real Ollama/GPU detection — registers whatever this host
    # actually has (may be nothing on a CI runner with no Ollama).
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


print("\n== Dashboard ==")
r = GET("/prompt-studio/dashboard")
d = r.json()
check("GET /prompt-studio/dashboard", r.status_code == 200, r.content[:200])
for k in ["totalPrompts", "approvedPrompts", "executionsToday", "averageLatencyMs", "averageTokens", "averageCost"]:
    check(f"  dashboard.{k}", k in d)

print("\n== Prompt editor ==")
r = POST(
    "/prompt-studio/prompts",
    {
        "name": "Smoke Prompt",
        "description": "Smoke test prompt",
        "category": "General",
        "role": "System",
        "content": "Reply with exactly the single word: PONG",
        "status": "Draft",
        "owner": "smoke",
        "tags": ["smoke"],
    },
)
check("POST create prompt", r.status_code == 201, r.content[:200])
pid = r.json()["promptId"]

r = PUT(f"/prompt-studio/prompts/{pid}", {"name": "Smoke Prompt v2", "content": "Reply with exactly: PONG", "status": "Review"})
check("PUT update prompt", r.status_code == 200 and r.json()["name"] == "Smoke Prompt v2")

r = POST(f"/prompt-studio/prompts/{pid}/duplicate")
check("POST duplicate", r.status_code == 201 and r.json()["promptId"] != pid, r.content[:200])
dup_id = r.json()["promptId"]
check("  duplicate copies content", r.json()["content"] == "Reply with exactly: PONG")

r = GET(f"/prompt-studio/prompts/{pid}/export")
check("GET export", r.status_code == 200 and r.json()["promptId"] == pid)

r = POST("/prompt-studio/prompts/import", {"name": "Imported Prompt", "content": "Hello", "category": "General"})
check("POST import", r.status_code == 201 and r.json()["name"] == "Imported Prompt", r.content[:200])
imported_id = r.json()["promptId"]

r = POST(f"/prompt-studio/prompts/{dup_id}/archive")
check("POST archive", r.status_code == 200 and r.json()["status"] == "Archived")

r = GET("/prompt-studio/prompts")
check("GET prompts list", r.status_code == 200 and len(r.json()["prompts"]) >= 3, len(r.json().get("prompts", [])))

DELETE(f"/prompt-studio/prompts/{imported_id}")

print("\n== Execution & testing (real, Ollama-backed) ==")
# Refusal paths need no live Ollama.
r = POST("/prompt-studio/executions", {"promptId": pid, "modelId": "model_does_not_exist", "input": ""})
check("POST execute against unknown model is refused (404)", r.status_code == 404, r.status_code)

local_ollama_models = [m for m in GET("/llmops/models").json()["models"] if m["owner"] == "local-ollama"]

if local_ollama_models:
    model_id = local_ollama_models[0]["modelId"]

    r = POST("/prompt-studio/executions", {"promptId": pid, "modelId": model_id, "input": ""})
    check("POST execute against real Ollama", r.status_code == 201, r.content[:300])
    if r.status_code == 201:
        result = r.json()
        check("  success true", result["success"] is True, result)
        check("  real output produced", bool(result["output"]), result.get("output"))
        check("  real tokenizer counts", result["totalTokens"] > 0, result["totalTokens"])
        check("  latency is a real measured duration", result["latencyMs"] > 0)
        check("  cost is genuinely zero for local Ollama", result["cost"] == 0.0)

    r = POST("/prompt-studio/tests", {"promptId": pid, "modelId": model_id, "expectedOutput": "PONG"})
    check("POST run real test", r.status_code == 201, r.content[:300])
    if r.status_code == 201:
        test = r.json()
        check("  test recorded a real actual output", bool(test["actualOutput"]))
        check("  score matches pass/fail", test["score"] == (100.0 if test["passed"] else 0.0))

    r = GET("/prompt-studio/executions")
    check("GET executions", r.status_code == 200 and len(r.json()["executions"]) >= 1)

    print("\n== Optimizer (real, Ollama-backed) ==")
    r = POST(f"/prompt-studio/prompts/{pid}/optimize")
    check("POST optimize against real Ollama", r.status_code == 201, r.content[:300])
    if r.status_code == 201:
        opt = r.json()
        check("  real original token count", opt["originalTokens"] > 0, opt["originalTokens"])
        check("  real optimized token count", opt["optimizedTokens"] > 0, opt["optimizedTokens"])
        check("  real optimized content produced", bool(opt["optimizedContent"]))
        check("  savings computed from real counts", isinstance(opt["estimatedSavings"], (int, float)))

    print("\n== Analytics (computed live) ==")
    r = GET("/prompt-studio/analytics")
    check("GET analytics", r.status_code == 200, r.content[:200])
    analytics = r.json()["analytics"]
    check("  reflects the real execution just made", any(a["promptId"] == pid for a in analytics), analytics)
    row = next(a for a in analytics if a["promptId"] == pid)
    check("  executions count is real", row["executions"] >= 1, row)
else:
    print("  SKIP  no local Ollama model detected on this host — happy-path execution/test/optimizer assertions skipped")

print("\n== Chains ==")
r = POST("/prompt-studio/chains", {"name": "Smoke Chain", "description": "Smoke test chain", "owner": "smoke"})
check("POST create chain", r.status_code == 201, r.content[:200])
chain_id = r.json()["chainId"]

r = PUT(f"/prompt-studio/chains/{chain_id}", {"name": "Smoke Chain v2"})
check("PUT update chain", r.status_code == 200 and r.json()["name"] == "Smoke Chain v2")

r = GET("/prompt-studio/chains")
check("GET chains", r.status_code == 200 and len(r.json()["chains"]) >= 1)

print("\n== Chain steps & real execution ==")
r = POST(f"/prompt-studio/chains/{chain_id}/execute", {"modelId": "model_does_not_exist", "input": "x"})
check("POST execute a chain with no steps is refused (422)", r.status_code == 422, r.status_code)

r = POST(f"/prompt-studio/chains/{chain_id}/steps", {"promptId": pid, "label": "Step 1"})
check("POST add step", r.status_code == 201, r.content[:200])
step1_id = r.json()["stepId"]
check("  order assigned", r.json()["order"] == 0)

r = POST(f"/prompt-studio/chains/{chain_id}/steps", {"promptId": pid, "label": "Step 2"})
check("POST add second step", r.status_code == 201 and r.json()["order"] == 1, r.content[:200])
step2_id = r.json()["stepId"]

r = GET(f"/prompt-studio/chains/{chain_id}/steps")
check("GET steps", r.status_code == 200 and len(r.json()["steps"]) == 2, r.json())

r = PUT(f"/prompt-studio/chains/{chain_id}/steps/reorder", {"stepIds": [step2_id, step1_id]})
check("PUT reorder steps", r.status_code == 200, r.content[:200])
if r.status_code == 200:
    reordered = r.json()["steps"]
    check("  order reflects the new sequence", reordered[0]["stepId"] == step2_id and reordered[0]["order"] == 0)

if local_ollama_models:
    ollama_model_id = local_ollama_models[0]["modelId"]
    r = POST(f"/prompt-studio/chains/{chain_id}/execute", {"modelId": ollama_model_id, "input": "hello"})
    check("POST execute chain against real Ollama", r.status_code == 201, r.content[:300])
    if r.status_code == 201:
        run = r.json()
        check("  ran both real steps", len(run["steps"]) == 2, run.get("steps"))
        check("  each step recorded a real output", all(s["output"] for s in run["steps"]))
        check(
            "  second step's input threads the first step's real output",
            run["steps"][1]["input"].strip().endswith(run["steps"][0]["output"].strip()),
            run["steps"],
        )
        check("  totals are the real sum across steps", run["totalLatencyMs"] == sum(s["latencyMs"] for s in run["steps"]))
        check("  success true", run["success"] is True)

    r = GET(f"/prompt-studio/chains/{chain_id}/runs")
    check("GET chain runs", r.status_code == 200 and len(r.json()["runs"]) >= 1, r.content[:200])
else:
    print("  SKIP  no local Ollama model detected on this host — real chain execution assertions skipped")

r = DELETE(f"/prompt-studio/chains/{chain_id}/steps/{step1_id}")
check("DELETE a step", r.status_code == 204)
r = GET(f"/prompt-studio/chains/{chain_id}/steps")
check("  one step remains, order compacted", len(r.json()["steps"]) == 1 and r.json()["steps"][0]["order"] == 0, r.json())

r = DELETE(f"/prompt-studio/chains/{chain_id}")
check("DELETE chain", r.status_code == 204)

print("\n== Collections ==")
r = POST("/prompt-studio/collections", {"name": "Smoke Collection", "prompts": [pid]})
check("POST create collection", r.status_code == 201, r.content[:200])
collection_id = r.json()["collectionId"]
check("  collection carries prompt ids", r.json()["prompts"] == [pid])

r = GET("/prompt-studio/collections")
check("GET collections", r.status_code == 200 and len(r.json()["collections"]) >= 1)

r = DELETE(f"/prompt-studio/collections/{collection_id}")
check("DELETE collection", r.status_code == 204)

print("\n== Permissions ==")
r = c.post(
    "/api/v1/auth/login",
    data=json.dumps({"email": "viewer@primeagentic.ai", "password": "Prime@123"}),
    content_type="application/json",
)
assert r.status_code == 200, r.content[:300]
VH = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['accessToken']}"}
r = c.get("/api/v1/prompt-studio/prompts", **VH)
check("viewer can read prompts", r.status_code == 200, r.status_code)
r = c.post(
    "/api/v1/prompt-studio/prompts",
    data=json.dumps({"name": "Should Not Exist"}),
    content_type="application/json",
    **VH,
)
check("viewer cannot create a prompt (403)", r.status_code == 403, r.status_code)

DELETE(f"/prompt-studio/prompts/{pid}")

print("\n== Sprint 1-8 regression ==")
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
    "/marketplace",
    "/mcp/servers",
    "/approvals",
    "/crew",
]:
    status_code = GET(p).status_code
    check(f"GET {p}", status_code == 200, status_code)

print(f"\n{'=' * 54}\n  PASSED {ok}   FAILED {fail}\n{'=' * 54}")
raise SystemExit(1 if fail else 0)
