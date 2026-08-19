"""Data Lineage (Sprint 15).

No lineage-tracking engine exists, so a lineage graph is derived live from
real `DataPipeline` rows: any pipeline whose `source` or `destination`
matches an asset's name contributes a real node/edge to that asset's graph.
This is the same "derive, don't duplicate" reasoning `lineage_service`'s
peers (`inventory_service`, `audit_repository_service`) document — nothing
here is invented, and an asset nobody's pipelines reference gets an honest
single-node, empty-edge graph rather than a fabricated one.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.dataops import DataAsset, DataPipeline


class LineageService:
    def for_asset(self, db: Session, asset: DataAsset) -> dict:
        pipelines = list(db.scalars(select(DataPipeline)))
        nodes: dict[str, dict] = {
            asset.asset_id: {"nodeId": asset.asset_id, "name": asset.name, "nodeType": "Transformation"}
        }
        edges: list[dict] = []

        for pipeline in pipelines:
            if pipeline.source and pipeline.source == asset.name:
                src_id = f"src_{pipeline.pipeline_id}"
                nodes[src_id] = {"nodeId": src_id, "name": pipeline.source, "nodeType": "Source"}
                edges.append({"fromNodeId": src_id, "toNodeId": asset.asset_id})
            if pipeline.destination and pipeline.destination == asset.name:
                dst_id = f"dst_{pipeline.pipeline_id}"
                nodes[dst_id] = {"nodeId": dst_id, "name": pipeline.destination, "nodeType": "Target"}
                edges.append({"fromNodeId": asset.asset_id, "toNodeId": dst_id})

        return {
            "lineageId": public_id("dlin"),
            "assetId": asset.asset_id,
            "nodes": list(nodes.values()),
            "edges": edges,
        }

    def all(self, db: Session) -> list[dict]:
        assets = list(db.scalars(select(DataAsset)))
        return [self.for_asset(db, asset) for asset in assets]


lineage_service = LineageService()
