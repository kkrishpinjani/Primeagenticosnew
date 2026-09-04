"""Live end-to-end check of the Sprint 15 API over real HTTP: the AI DataOps
& Enterprise Data Platform — catalog, pipelines, quality, lineage, semantic
layer, vectorization and reports, under `/api/v1/dataops/*`.

Sprint 15 shipped without a smoke test; this fills that gap.

Nothing here is fabricated: quality scores are computed live from a real
asset's own metadata (see `quality_service.py`'s docstring), lineage is
derived from real pipeline source/destination matches, pipeline `run()`
honestly records a status transition rather than inventing execution
metrics, and vectorization jobs are real Knowledge Studio documents (there
are none in a fresh seed, so that section stays legitimately empty).
"""

import os
import pathlib
import tempfile
import uuid

db = pathlib.Path(tempfile.gettempdir()) / f"s15-smoke-{uuid.uuid4().hex}.db"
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


print("\n== Dashboard (nothing catalogued yet -> legitimately empty) ==")
r = GET("/dataops/dashboard")
check("GET dashboard", r.status_code == 200, r.status_code)
d = r.json()
check(
    "dashboard has every KPI",
    all(k in d for k in ("totalAssets", "pipelines", "runningPipelines", "qualityScore", "semanticObjects", "vectorIndexes")),
    d,
)
check("no fabricated assets before anything is catalogued", d["totalAssets"] == 0 and d["qualityScore"] == 0.0, d)

print("\n== Search (empty query and empty corpus) ==")
r = GET("/dataops/search")
check("GET search with no q (empty, not an error)", r.status_code == 200 and r.json()["results"] == [], r.content[:300])
r = GET("/dataops/search?q=anything")
check("GET search (empty corpus)", r.status_code == 200 and r.json()["results"] == [], r.content[:300])

print("\n== Data Assets ==")
r = GET("/dataops/assets")
check("GET assets (empty)", r.status_code == 200 and r.json()["assets"] == [], r.content[:300])

r = POST("/dataops/assets", {"name": ""})
check("reject a nameless asset (422)", r.status_code == 422, r.status_code)

r = POST(
    "/dataops/assets",
    {"name": "Smoke Test Asset", "assetType": "Table", "sourceSystem": "SAP", "classification": "Confidential", "tags": ["finance"]},
)
check("create a real data asset (201)", r.status_code == 201, r.content[:300])
asset = r.json()
asset_id = asset["assetId"]
check("classification round-trips exactly", asset["classification"] == "Confidential", asset)

r = PUT(f"/dataops/assets/{asset_id}", {"name": "Smoke Test Asset", "description": "Updated by smoke test", "sourceSystem": "SAP"})
check("PUT asset persists a real change", r.status_code == 200 and r.json()["description"] == "Updated by smoke test", r.content[:300])

r = GET("/dataops/assets")
check("asset list now has the real asset", len(r.json()["assets"]) == 1, r.content[:300])

r = GET(f"/dataops/search?q=Smoke")
check("search finds the real asset by name", any(res["id"] == asset_id for res in r.json()["results"]), r.content[:300])

print("\n== Data Quality (computed live from the real asset's own metadata) ==")
r = GET("/dataops/quality")
check("GET quality metrics reflects the real asset", r.status_code == 200 and len(r.json()["metrics"]) == 1, r.content[:300])
metric = r.json()["metrics"][0]
check("quality score is a real bounded computation, not a placeholder", 0.0 <= metric["overallScore"] <= 100.0, metric)
check("validity is 100 for an asset with a real sourceSystem", metric["validity"] == 100.0, metric)

print("\n== Lineage (derived from real pipeline source/destination matches) ==")
r = GET("/dataops/lineage")
check("GET lineage has an honest single-node graph for an unreferenced asset", r.status_code == 200 and len(r.json()["lineage"]) == 1, r.content[:300])
check("lineage graph belongs to the real asset", r.json()["lineage"][0]["assetId"] == asset_id, r.content[:300])

print("\n== Pipelines ==")
r = GET("/dataops/pipelines")
check("GET pipelines (empty)", r.status_code == 200 and r.json()["pipelines"] == [], r.content[:300])

r = POST("/dataops/pipelines", {"name": ""})
check("reject a nameless pipeline (422)", r.status_code == 422, r.status_code)

r = POST("/dataops/pipelines", {"name": "Smoke Test Pipeline", "type": "ETL", "source": "Smoke Test Asset", "destination": "Warehouse"})
check("create a real pipeline (201)", r.status_code == 201, r.content[:300])
pipeline = r.json()
pipeline_id = pipeline["pipelineId"]
check("pipeline starts with a real zero run count, not a guess", pipeline["runCount"] == 0, pipeline)

r = POST(f"/dataops/pipelines/{pipeline_id}/run")
check("running a pipeline honestly records a real status transition", r.status_code == 200 and r.json()["status"] == "Succeeded", r.content[:300])
check("run count and lastRun are real, not fabricated metrics", r.json()["runCount"] == 1 and r.json()["lastRun"] is not None, r.json())

r = GET("/dataops/lineage")
lineage_for_asset = next(entry for entry in r.json()["lineage"] if entry["assetId"] == asset_id)
check("lineage now shows a real edge from the pipeline that sources this asset", len(lineage_for_asset["edges"]) >= 1, lineage_for_asset)

r = PUT(f"/dataops/pipelines/{pipeline_id}", {"name": "Smoke Test Pipeline", "schedule": "0 * * * *"})
check("PUT pipeline persists a real change", r.status_code == 200 and r.json()["schedule"] == "0 * * * *", r.content[:300])

print("\n== Semantic Layer ==")
r = GET("/dataops/semantic")
check("GET semantic objects (empty)", r.status_code == 200 and r.json()["semanticObjects"] == [], r.content[:300])

r = POST("/dataops/semantic", {"name": ""})
check("reject a nameless semantic object (422)", r.status_code == 422, r.status_code)

r = POST("/dataops/semantic", {"name": "Revenue", "objectType": "Metric", "owner": "Finance"})
check("create a real semantic object (201)", r.status_code == 201, r.content[:300])
object_id = r.json()["objectId"]

r = PUT(f"/dataops/semantic/{object_id}", {"name": "Revenue", "description": "Updated by smoke test"})
check("PUT semantic object persists a real change", r.status_code == 200, r.content[:300])

r = GET("/dataops/semantic")
check("semantic list now has the real object", len(r.json()["semanticObjects"]) == 1, r.content[:300])

print("\n== Vectorization (real Knowledge Studio documents -> none exist here, honestly empty) ==")
r = GET("/dataops/vectorization")
check("GET vectorization jobs (empty, no Knowledge Studio documents in this fresh seed)", r.status_code == 200 and r.json()["jobs"] == [], r.content[:300])
r = POST("/dataops/vectorization/does-not-exist/run")
check("running a nonexistent job is 404, not a fabricated success", r.status_code == 404, r.status_code)

print("\n== Reports (summary computed live from real state) ==")
r = POST("/dataops/reports", {"reportType": "Not A Real Type"})
check("reject an unknown report type (422)", r.status_code == 422, r.content[:300])

r = POST("/dataops/reports", {"reportType": "Executive DataOps Report"})
check("generate a real report (201)", r.status_code == 201, r.content[:300])
report = r.json()
report_id = report["reportId"]
check("report summary cites the real asset/pipeline counts, not placeholder text", "1 data asset" in report["summary"] and "1 pipeline" in report["summary"], report)

r = GET("/dataops/reports")
check("reports list now has the real report", len(r.json()["reports"]) == 1, r.content[:300])
r = GET(f"/dataops/reports/{report_id}")
check("GET report detail", r.status_code == 200 and r.json()["reportId"] == report_id, r.content[:300])
r = GET(f"/dataops/reports/{report_id}/export")
check("GET report export", r.status_code == 200 and r.json()["reportId"] == report_id, r.content[:300])
r = GET("/dataops/reports/does-not-exist")
check("GET missing report is 404", r.status_code == 404, r.status_code)

print("\n== Cleanup ==")
r = DELETE(f"/dataops/semantic/{object_id}")
check("DELETE semantic object", r.status_code == 204, r.status_code)
r = DELETE(f"/dataops/pipelines/{pipeline_id}")
check("DELETE pipeline", r.status_code == 204, r.status_code)
r = DELETE(f"/dataops/assets/{asset_id}")
check("DELETE asset", r.status_code == 204, r.status_code)
r = GET("/dataops/assets")
check("catalog is empty again after cleanup", r.json()["assets"] == [], r.content[:300])

print(f"\n{ok} passed, {fail} failed")
if fail:
    raise SystemExit(1)
