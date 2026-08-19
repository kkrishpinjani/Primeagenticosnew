"""Unified search across DataOps resources (Sprint 15). A plain, real
substring match over real catalog/pipeline/semantic rows — no separate
search index exists yet."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.dataops import DataAsset, DataPipeline, SemanticObject


class DataOpsSearchService:
    def search(self, db: Session, query: str) -> list[dict]:
        q = (query or "").strip().lower()
        if not q:
            return []

        results: list[dict] = []

        for asset in db.scalars(select(DataAsset)):
            haystack = " ".join([asset.name, asset.description, asset.owner, asset.source_system])
            if q in haystack.lower():
                results.append(
                    {
                        "kind": "Asset",
                        "id": asset.asset_id,
                        "title": asset.name,
                        "detail": f"{asset.asset_type} · {asset.owner or 'Unowned'}",
                    }
                )

        for pipeline in db.scalars(select(DataPipeline)):
            haystack = " ".join([pipeline.name, pipeline.source, pipeline.destination, pipeline.owner])
            if q in haystack.lower():
                results.append(
                    {
                        "kind": "Pipeline",
                        "id": pipeline.pipeline_id,
                        "title": pipeline.name,
                        "detail": f"{pipeline.type} · {pipeline.status}",
                    }
                )

        for obj in db.scalars(select(SemanticObject)):
            haystack = " ".join([obj.name, obj.description, obj.owner])
            if q in haystack.lower():
                results.append(
                    {
                        "kind": "Semantic",
                        "id": obj.object_id,
                        "title": obj.name,
                        "detail": obj.object_type,
                    }
                )

        return results


dataops_search_service = DataOpsSearchService()
