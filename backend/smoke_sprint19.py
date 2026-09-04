"""Live end-to-end check of the Sprint 19 API over real HTTP: the Enterprise
AI Marketplace & Asset Hub — dashboard, catalog search, publishing,
certification, versions, ratings, collections, reports, and search — plus a
regression check that the pre-existing Sprint 1/7 marketplace still answers
`/marketplace` unaffected.
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s19-smoke-{uuid.uuid4().hex}.db"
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
from app.db.seed_marketplace import seed_marketplace  # noqa: E402
from app.db.seed_platform import seed_platform  # noqa: E402
from app.db.session import Base, SessionLocal, engine  # noqa: E402

Base.metadata.create_all(bind=engine)
with SessionLocal() as s:
    seed(s)
    seed_admin(s)
    seed_platform(s)
    seed_llmops(s)
    seed_marketplace(s)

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


print("\n== Regression: pre-existing Sprint 1/7 marketplace is untouched ==")
r = GET("/marketplace")
check("GET legacy /marketplace still answers", r.status_code == 200, r.status_code)
r = GET("/integrations/marketplace")
check("GET legacy /integrations/marketplace still answers", r.status_code == 200, r.status_code)

print("\n== Dashboard ==")
r = GET("/marketplace/dashboard")
check("GET dashboard", r.status_code == 200, r.status_code)
d = r.json()
check(
    "dashboard has all six KPIs",
    all(k in d for k in ("totalAssets", "publishedAssets", "certifiedAssets", "activePublishers", "totalDownloads", "averageRating")),
    d,
)
check("seeded dashboard is non-empty", d["totalAssets"] >= 15, d)

print("\n== Catalog ==")
r = GET("/marketplace/assets")
check("GET assets", r.status_code == 200, r.status_code)
assets = r.json()["assets"]
check("catalog has seeded assets", len(assets) >= 15, len(assets))

r = GET("/marketplace/assets?assetType=Connector")
check("filter by assetType", r.status_code == 200 and all(a["assetType"] == "Connector" for a in r.json()["assets"]), r.content[:300])

r = GET("/marketplace/assets?q=contract")
check("search by text", r.status_code == 200 and len(r.json()["assets"]) >= 1, r.content[:300])

print("\n== Publishing ==")
r = POST("/marketplace/assets", {"name": ""})
check("reject a nameless asset (422)", r.status_code == 422, r.status_code)

r = POST(
    "/marketplace/assets",
    {
        "name": "Smoke Test Agent",
        "description": "Created by the Sprint 19 smoke test.",
        "assetType": "Agent",
        "publisher": "Smoke Tester",
        "tags": ["smoke"],
    },
)
check("POST publish asset", r.status_code == 201, r.content[:300])
asset = r.json()
aid = asset["assetId"]
check("published asset starts Published", asset["status"] == "Published", asset)
check("initial version is 1.0.0", asset["currentVersion"] == "1.0.0", asset)

r = GET(f"/marketplace/assets/{aid}")
check("GET asset detail", r.status_code == 200 and r.json()["assetId"] == aid, r.content[:300])

r = POST(
    "/marketplace/assets",
    {"name": "Bad Source Link", "assetType": "Model", "sourceModule": "llmops", "sourceId": "does-not-exist"},
)
check("reject a source link to a non-existent object (404)", r.status_code == 404, r.status_code)

print("\n== Versioning ==")
r = PUT(f"/marketplace/assets/{aid}", {"currentVersion": "1.1.0", "releaseNotes": "Smoke test bump."})
check("PUT update bumps version", r.status_code == 200 and r.json()["currentVersion"] == "1.1.0", r.content[:300])

r = GET(f"/marketplace/assets/{aid}/versions")
check("GET versions has two entries", r.status_code == 200 and len(r.json()["versions"]) == 2, r.content[:300])

print("\n== Certification ==")
r = POST(f"/marketplace/assets/{aid}/certify", {"comments": "Looks good."})
check("POST certify asset", r.status_code == 201, r.content[:300])
cert = r.json()
check("certification is Approved", cert["status"] == "Approved", cert)

r = GET(f"/marketplace/assets/{aid}/certifications")
check("GET certifications", r.status_code == 200 and len(r.json()["certifications"]) == 1, r.content[:300])

print("\n== Ratings ==")
r = POST(f"/marketplace/assets/{aid}/ratings", {"stars": 5, "review": "Excellent."})
check("POST add rating", r.status_code == 201, r.content[:300])

r = GET(f"/marketplace/assets/{aid}/ratings")
check("GET ratings", r.status_code == 200 and len(r.json()["ratings"]) == 1, r.content[:300])

r = GET(f"/marketplace/assets/{aid}")
check("asset rating average reflects the new rating", r.json()["rating"] == 5.0, r.json())

print("\n== Installation ==")
r = POST("/marketplace/assets", {"name": "Draft Only Asset", "assetType": "Agent"})
draft_id = r.json()["assetId"]
r2 = PUT(f"/marketplace/assets/{draft_id}", {"status": "Draft"})
check("force asset back to Draft for the install-guard check", r2.status_code == 200 and r2.json()["status"] == "Draft", r2.content[:300])
r = POST(f"/marketplace/assets/{draft_id}/install")
check("reject installing a Draft asset (409)", r.status_code == 409, r.status_code)

before = GET(f"/marketplace/assets/{aid}").json()["downloads"]
r = POST(f"/marketplace/assets/{aid}/install")
check("POST install published asset", r.status_code == 200, r.content[:300])
after = r.json()["downloads"]
check("downloads incremented by install", after == before + 1, (before, after))

print("\n== Delete ==")
r = DELETE(f"/marketplace/assets/{draft_id}")
check("DELETE asset", r.status_code == 204, r.status_code)
r = GET(f"/marketplace/assets/{draft_id}")
check("deleted asset now 404s", r.status_code == 404, r.status_code)

print("\n== Collections ==")
r = GET("/marketplace/collections")
check("GET collections", r.status_code == 200, r.status_code)
collections = r.json()["collections"]
check("seeded collections present", len(collections) >= 4, len(collections))
check("collection asset counts are non-zero", all(c["assetCount"] > 0 for c in collections), collections)

print("\n== Reports ==")
r = GET("/marketplace/reports")
check("GET reports (seeded)", r.status_code == 200 and len(r.json()["reports"]) >= 4, r.content[:300])

r = POST("/marketplace/reports", {"reportType": "Executive"})
check("POST generate report", r.status_code == 201, r.content[:300])
report = r.json()
rid = report["reportId"]
check("generated report has a real computed summary", str(d["totalAssets"]) in report["summary"] or len(report["summary"]) > 20, report)

r = GET(f"/marketplace/reports/{rid}")
check("GET report detail", r.status_code == 200 and r.json()["reportId"] == rid, r.content[:300])

r = GET(f"/marketplace/reports/{rid}/export")
check("GET report export", r.status_code == 200 and "dashboard" in r.json(), r.content[:300])

print("\n== Search ==")
r = GET("/marketplace/search?q=connector")
check("GET global search", r.status_code == 200 and len(r.json()["assets"]) >= 1, r.content[:300])

print(f"\n{ok} passed, {fail} failed")
if fail:
    raise SystemExit(1)
