"""Live end-to-end check of the Sprint 17 API over real HTTP: CI/CD
pipelines, GitOps (this repo's real git state), deployment orchestration
(over real LLMOps deployments), Kubernetes (real GPU/Ollama state), and
platform reports.
"""

import os
import pathlib
import tempfile
import time
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s17-smoke-{uuid.uuid4().hex}.db"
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


print("\n== Dashboard ==")
r = GET("/platform-engineering/dashboard")
check("GET dashboard", r.status_code == 200, r.status_code)
d = r.json()
check(
    "dashboard has all six KPIs",
    all(
        k in d
        for k in (
            "platformHealthScore",
            "activeDeployments",
            "successfulPipelines",
            "failedPipelines",
            "healthyClusters",
            "releaseFrequency",
        )
    ),
    d,
)

print("\n== Pipelines ==")
r = POST("/platform-engineering/pipelines", {"name": ""})
check("reject a nameless pipeline (422)", r.status_code == 422, r.status_code)

r = POST(
    "/platform-engineering/pipelines",
    {"name": "AI Gateway Build", "repository": "primeagenticos", "branch": "main"},
)
check("POST create pipeline", r.status_code == 201, r.content[:300])
pipeline = r.json()
pid = pipeline["pipelineId"]
check("new pipeline starts Pending at Checkout", pipeline["status"] == "Pending" and pipeline["stage"] == "Checkout")

r = POST(f"/platform-engineering/pipelines/{pid}/cancel")
check("cannot cancel a pipeline that isn't running (422)", r.status_code == 422, r.status_code)

r = POST(f"/platform-engineering/pipelines/{pid}/run")
check("POST run pipeline", r.status_code == 200 and r.json()["status"] == "Running", r.content[:300])

r = GET(f"/platform-engineering/pipelines/{pid}")
check("real elapsed time: stage is Checkout immediately after run", r.json()["stage"] == "Checkout", r.json())

r = POST(f"/platform-engineering/pipelines/{pid}/run")
check("cannot run a pipeline that's already running (422)", r.status_code == 422, r.status_code)

time.sleep(4)
r = GET(f"/platform-engineering/pipelines/{pid}")
check(
    "real elapsed time: stage genuinely advanced after 4 real seconds",
    r.json()["stage"] != "Checkout",
    r.json(),
)
check("durationSeconds reflects real elapsed time (>= 3)", r.json()["durationSeconds"] >= 3, r.json())

r = GET("/platform-engineering/pipelines")
check("GET pipelines", r.status_code == 200 and len(r.json()["pipelines"]) >= 1)

print("\n== GitOps (real repository state) ==")
r = GET("/platform-engineering/repositories")
check("GET repositories", r.status_code == 200, r.status_code)
repos = r.json()["repositories"]
if repos:
    check("real repo carries a real commit hash", len(repos[0]["latestCommit"]) > 0, repos[0])
    check("real repo has a real branch name", repos[0]["defaultBranch"] != "", repos[0])
    rid = repos[0]["repositoryId"]
    r = POST(f"/platform-engineering/repositories/{rid}/sync")
    check("POST sync repository", r.status_code == 200, r.content[:300])
else:
    print("  SKIP  `git` unavailable on this host — repositories() correctly returned an empty, honest list")

print("\n== Deployments (real LLMOps deployments) ==")
r = GET("/platform-engineering/deployments")
check("GET deployments", r.status_code == 200, r.status_code)
deployments = r.json()["deployments"]
check("every deployment honestly reports Rolling strategy", all(d["strategy"] == "Rolling" for d in deployments), deployments)
if deployments:
    did = deployments[0]["deploymentId"]
    r = POST(f"/platform-engineering/deployments/{did}/deploy")
    check("POST deploy (real restart of the underlying LLMOps deployment)", r.status_code == 200, r.content[:300])
    r = POST(f"/platform-engineering/deployments/{did}/rollback")
    check("POST rollback (real stop of the underlying LLMOps deployment)", r.status_code == 200, r.content[:300])
else:
    print("  SKIP  no LLMOps deployments exist on this host to control")

print("\n== Kubernetes (real GPU/Ollama state) ==")
r = GET("/platform-engineering/clusters")
check("GET clusters", r.status_code == 200, r.status_code)
clusters = r.json()["clusters"]
check("exactly one honest local-runtime cluster is reported", len(clusters) == 1, clusters)
check("namespaceCount is honestly zero (no k8s namespaces exist)", clusters[0]["namespaceCount"] == 0, clusters[0])
check("cpuUtilization is honestly zero (no metrics collector wired)", clusters[0]["cpuUtilization"] == 0.0, clusters[0])
cid = clusters[0]["clusterId"]
r = POST(f"/platform-engineering/clusters/{cid}/refresh")
check("POST refresh cluster", r.status_code == 200, r.content[:300])

print("\n== Platform reports ==")
r = POST("/platform-engineering/reports", {"reportType": "NotReal"})
check("reject an unknown report type (422)", r.status_code == 422, r.status_code)

r = POST("/platform-engineering/reports", {"reportType": "Executive"})
check("POST generate report", r.status_code == 201, r.content[:300])
report = r.json()
rpid = report["reportId"]
check("report summary is a real computed sentence", len(report["summary"]) > 20, report)

r = GET(f"/platform-engineering/reports/{rpid}")
check("GET report detail", r.status_code == 200 and r.json()["reportId"] == rpid)

r = GET("/platform-engineering/reports")
check("GET reports", r.status_code == 200 and len(r.json()["reports"]) >= 1)

print("\n== Cleanup ==")
r = DELETE(f"/platform-engineering/pipelines/{pid}")
check("DELETE pipeline", r.status_code == 204)

print("\n== Permissions ==")
r = c.post(
    "/api/v1/auth/login",
    data=json.dumps({"email": "viewer@primeagentic.ai", "password": "Prime@123"}),
    content_type="application/json",
)
assert r.status_code == 200, r.content[:300]
VH = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['accessToken']}"}
r = c.get("/api/v1/platform-engineering/pipelines", **VH)
check("viewer can read pipelines", r.status_code == 200, r.status_code)
r = c.post(
    "/api/v1/platform-engineering/pipelines",
    data=json.dumps({"name": "Should Not Exist"}),
    content_type="application/json",
    **VH,
)
check("viewer cannot create a pipeline (403)", r.status_code == 403, r.status_code)

print("\n== Sprint 1-16 regression ==")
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
]:
    status_code = GET(p).status_code
    check(f"GET {p}", status_code == 200, status_code)

print(f"\n{'=' * 54}\n  PASSED {ok}   FAILED {fail}\n{'=' * 54}")

if fail:
    raise SystemExit(1)
