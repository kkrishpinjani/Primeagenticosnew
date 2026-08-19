"""DataOps executive dashboard (Sprint 15). Every figure is aggregated live
from the same real rows the individual modules read — nothing is cached or
duplicated, same discipline `finops`'s `FinOpsDashboardView` documents."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.dataops import DataAsset, DataPipeline, SemanticObject
from app.models.knowledge import KnowledgeBase
from app.services.quality_service import quality_service


class DataOpsDashboardService:
    def dashboard(self, db: Session) -> dict:
        total_assets = db.scalar(select(func.count(DataAsset.id))) or 0
        pipelines = db.scalar(select(func.count(DataPipeline.id))) or 0
        running_pipelines = (
            db.scalar(select(func.count(DataPipeline.id)).where(DataPipeline.status == "Running")) or 0
        )
        semantic_objects = db.scalar(select(func.count(SemanticObject.id))) or 0
        vector_indexes = db.scalar(select(func.count(KnowledgeBase.id))) or 0

        metrics = quality_service.metrics(db)
        quality_score = (
            round(sum(m["overallScore"] for m in metrics) / len(metrics), 1) if metrics else 0.0
        )

        return {
            "totalAssets": total_assets,
            "pipelines": pipelines,
            "runningPipelines": running_pipelines,
            "qualityScore": quality_score,
            "semanticObjects": semantic_objects,
            "vectorIndexes": vector_indexes,
        }


dataops_dashboard_service = DataOpsDashboardService()
