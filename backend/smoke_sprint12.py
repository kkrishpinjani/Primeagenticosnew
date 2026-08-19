"""Live end-to-end check of the Sprint 12 API over real HTTP.

Boots Django against a throwaway SQLite database, seeds it, logs in as the
demo admin and exercises every AI Governance, Risk & Compliance route through
the actual request cycle: authentication, permissions, views, services,
database.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s12-smoke-{uuid.uuid4().hex}.db"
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
from app.db.seed_governance import seed_governance  # noqa: E402
from app.db.seed_llmops import seed_llmops  # noqa: E402
from app.db.seed_platform import seed_platform  # noqa: E402
from app.db.session import Base, SessionLocal, engine  # noqa: E402

Base.metadata.create_all(bind=engine)
with SessionLocal() as s:
    seed(s)
    seed_admin(s)
    seed_platform(s)
    seed_llmops(s)
    seed_governance(s)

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
r = GET("/governance/dashboard")
check("GET dashboard", r.status_code == 200, r.status_code)
d = r.json()
check(
    "dashboard has all six KPIs",
    all(
        k in d
        for k in (
            "activePolicies",
            "openRisks",
            "pendingApprovals",
            "complianceScore",
            "auditEvidence",
            "governedAssets",
        )
    ),
    d,
)

print("\n== Policy lifecycle ==")
r = POST("/governance/policies", {"name": ""})
check("reject a nameless policy (422)", r.status_code == 422, r.status_code)

r = POST(
    "/governance/policies",
    {
        "name": "Responsible AI Use Policy",
        "description": "Governs acceptable use of generative AI across the org.",
        "category": "Ethics",
        "owner": "governance-team",
        "status": "Draft",
    },
)
check("POST create policy", r.status_code == 201, r.content[:300])
policy = r.json()
pid = policy["policyId"]
check("policy carries submitted fields", policy["name"] == "Responsible AI Use Policy")

r = PUT(f"/governance/policies/{pid}", {**policy, "status": "Published"})
check("PUT publish policy", r.status_code == 200 and r.json()["status"] == "Published")

r = GET("/governance/policies")
check("GET policies", r.status_code == 200 and len(r.json()["policies"]) >= 1)

r = GET("/governance/dashboard")
check("published policy counted in dashboard", r.json()["activePolicies"] >= 1)

print("\n== Risk register ==")
r = POST("/governance/risks", {"title": ""})
check("reject a titleless risk (422)", r.status_code == 422, r.status_code)

r = POST(
    "/governance/risks",
    {
        "title": "Prompt injection via untrusted tool output",
        "description": "Agents that consume external content may be steered by embedded instructions.",
        "category": "Security",
        "severity": "Critical",
        "likelihood": "Possible",
        "owner": "security-team",
    },
)
check("POST create risk", r.status_code == 201, r.content[:300])
risk = r.json()
rid = risk["riskId"]
check("risk carries submitted severity", risk["severity"] == "Critical")

r = GET("/governance/dashboard")
check("open risk counted in dashboard", r.json()["openRisks"] >= 1)

r = PUT(f"/governance/risks/{rid}", {**risk, "status": "Mitigated"})
check("PUT mitigate risk", r.status_code == 200 and r.json()["status"] == "Mitigated")

r = GET("/governance/risks")
check("GET risks", r.status_code == 200 and len(r.json()["risks"]) >= 1)

print("\n== Compliance ==")
r = GET("/governance/compliance")
check("GET compliance", r.status_code == 200, r.status_code)
compliance = r.json()
check("real named frameworks seeded", any("NIST" in f["name"] for f in compliance["frameworks"]))
check("controls exist under those frameworks", len(compliance["controls"]) > 0)
check(
    "controls start honestly unassessed",
    all(ctrl["status"] == "Not Assessed" for ctrl in compliance["controls"]),
)

print("\n== Model approvals (real llmops models) ==")
r = GET("/governance/approvals")
check("GET approvals", r.status_code == 200, r.status_code)
approvals = r.json()["approvals"]
if approvals:
    approval = approvals[0]
    check("approval references a real model name", approval["modelName"] != "")
    aid = approval["approvalId"]

    r = POST(f"/governance/approvals/{aid}/reject", {"comments": "Needs a risk assessment first."})
    check("POST reject approval", r.status_code == 200 and r.json()["status"] == "Rejected")
    check("rejection comments recorded", r.json()["comments"] == "Needs a risk assessment first.")

    r = POST(f"/governance/approvals/{aid}/reject", {"comments": "again"})
    check("cannot re-reject a completed approval (422)", r.status_code == 422, r.status_code)

    second = next((a for a in approvals if a["approvalId"] != aid), None)
    if second:
        r = POST(f"/governance/approvals/{second['approvalId']}/approve")
        check("POST approve approval", r.status_code == 200 and r.json()["status"] == "Approved")
else:
    print("  SKIP  no llmops models were registered on this host — approval seed had nothing to gate")

print("\n== Model cards (derived from real llmops models) ==")
r = GET("/governance/model-cards")
check("GET model cards", r.status_code == 200, r.status_code)
cards = r.json()["modelCards"]
if cards:
    check("model card carries a real model name", cards[0]["model"] != "")
    check("evaluation summary is a real sentence, not empty", cards[0]["evaluationSummary"] != "")

print("\n== Audit evidence (aggregated live) ==")
r = GET("/governance/evidence")
check("GET evidence", r.status_code == 200, r.status_code)

print("\n== AI asset inventory (aggregated live across modules) ==")
r = GET("/governance/assets")
check("GET assets", r.status_code == 200, r.status_code)
assets = r.json()["assets"]
check("inventory has assets", len(assets) > 0)
check(
    "inventory items carry a real asset type",
    all(a["assetType"] in ("Model", "Prompt", "Agent", "Workflow", "Dataset", "Tool", "KnowledgeBase") for a in assets),
)

print("\n== Governance reports ==")
r = POST("/governance/reports", {"reportType": "Not A Real Type"})
check("reject an unknown report type (422)", r.status_code == 422, r.status_code)

r = POST("/governance/reports", {"reportType": "Executive Governance Summary"})
check("POST generate report", r.status_code == 201, r.content[:300])
report = r.json()
rpid = report["reportId"]
check("report summary is a real computed sentence", len(report["summary"]) > 20)

r = GET(f"/governance/reports/{rpid}")
check("GET report detail", r.status_code == 200 and r.json()["reportId"] == rpid)

r = GET("/governance/reports")
check("GET reports", r.status_code == 200 and len(r.json()["reports"]) >= 1)

print("\n== Cleanup ==")
r = DELETE(f"/governance/risks/{rid}")
check("DELETE risk", r.status_code == 204)
r = DELETE(f"/governance/policies/{pid}")
check("DELETE policy", r.status_code == 204)

print("\n== Permissions ==")
r = c.post(
    "/api/v1/auth/login",
    data=json.dumps({"email": "viewer@primeagentic.ai", "password": "Prime@123"}),
    content_type="application/json",
)
assert r.status_code == 200, r.content[:300]
VH = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['accessToken']}"}
r = c.get("/api/v1/governance/policies", **VH)
check("viewer can read policies", r.status_code == 200, r.status_code)
r = c.post(
    "/api/v1/governance/policies",
    data=json.dumps({"name": "Should Not Exist"}),
    content_type="application/json",
    **VH,
)
check("viewer cannot create a policy (403)", r.status_code == 403, r.status_code)

print("\n== Sprint 1-11 regression ==")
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
