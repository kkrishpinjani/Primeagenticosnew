"""DataOps reports (Sprint 15). `summary` is computed live from real catalog,
pipeline, quality and vectorization state at generation time — same
discipline `finops_report_service` and `governance_report_service` document."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.dataops import DataAsset, DataOpsReport
from app.services.dataops_dashboard_service import dataops_dashboard_service
from app.services.embedding_service import embedding_service

REPORT_TYPES = [
    "Enterprise Data Catalog Report",
    "Pipeline Health Report",
    "Pipeline SLA Report",
    "Data Quality Scorecard",
    "Lineage Coverage Report",
    "Semantic Model Report",
    "Embedding & Vector Index Report",
    "Data Classification Report",
    "Metadata Completeness Report",
    "Executive DataOps Report",
]


class DataOpsReportService:
    def list(self, db: Session) -> list[DataOpsReport]:
        return list(db.scalars(select(DataOpsReport).order_by(DataOpsReport.generated_at.desc())))

    def get(self, db: Session, report_id: str) -> DataOpsReport:
        row = db.scalar(select(DataOpsReport).where(DataOpsReport.report_id == report_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Report '{report_id}' was not found"
            )
        return row

    def generate(self, db: Session, report_type: str, generated_by: str = "system") -> DataOpsReport:
        if report_type not in REPORT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown report type '{report_type}'.",
            )

        dashboard = dataops_dashboard_service.dashboard(db)
        assets = list(db.scalars(select(DataAsset)))
        jobs = embedding_service.jobs(db)
        restricted = sum(1 for a in assets if a.classification in ("Confidential", "Restricted"))

        summary = (
            f"{dashboard['totalAssets']} data asset(s) cataloged ({restricted} confidential/restricted), "
            f"{dashboard['pipelines']} pipeline(s) registered ({dashboard['runningPipelines']} running), "
            f"average data quality score {dashboard['qualityScore']}%, "
            f"{dashboard['semanticObjects']} semantic object(s) defined, "
            f"{dashboard['vectorIndexes']} vector index(es) across {len(jobs)} embedding job(s)."
        )

        report = DataOpsReport(
            report_id=public_id("dorpt"),
            title=report_type,
            report_type=report_type,
            summary=summary,
            generated_by=generated_by,
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        return report


dataops_report_service = DataOpsReportService()
