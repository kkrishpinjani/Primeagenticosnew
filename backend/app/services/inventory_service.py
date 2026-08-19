"""AI asset inventory (Sprint 12) — queried live across every module's own
tables, never duplicated into a table of its own. See `app/models/governance.py`
module docstring for why.

`environment` has no real per-row source in any upstream table (none of
`AIModel`, `Prompt`, `Agent`, `Tool`, `Workflow`, `KnowledgeBase` or
`Dataset` track a deployment environment), so every asset reports
`"Production"` as a documented default rather than a measurement — a category
placeholder, not a fabricated metric. `owner` uses each row's real `owner`
column where one exists and falls back to `"system"` where it doesn't,
honestly reflecting that the upstream module never tracked one.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent, Tool
from app.models.knowledge import KnowledgeBase
from app.models.llmops import AIModel, Dataset
from app.models.promptstudio import Prompt
from app.models.workflow import Workflow


class InventoryService:
    def assets(self, db: Session) -> list[dict]:
        assets: list[dict] = []

        for model in db.scalars(select(AIModel)):
            assets.append(
                {
                    "assetId": model.model_id,
                    "name": model.name,
                    "assetType": "Model",
                    "owner": model.owner or "system",
                    "environment": "Production",
                    "status": "Registered",
                }
            )

        for prompt in db.scalars(select(Prompt)):
            assets.append(
                {
                    "assetId": prompt.prompt_id,
                    "name": prompt.name,
                    "assetType": "Prompt",
                    "owner": prompt.owner or "system",
                    "environment": "Production" if prompt.status == "Production" else "Development",
                    "status": prompt.status,
                }
            )

        for agent in db.scalars(select(Agent)):
            assets.append(
                {
                    "assetId": agent.agent_id,
                    "name": agent.name,
                    "assetType": "Agent",
                    "owner": "system",
                    "environment": "Production",
                    "status": agent.status,
                }
            )

        for workflow in db.scalars(select(Workflow)):
            assets.append(
                {
                    "assetId": workflow.workflow_id,
                    "name": workflow.name,
                    "assetType": "Workflow",
                    "owner": "system",
                    "environment": "Production" if workflow.status == "Published" else "Development",
                    "status": workflow.status,
                }
            )

        for dataset in db.scalars(select(Dataset)):
            assets.append(
                {
                    "assetId": dataset.dataset_id,
                    "name": dataset.name,
                    "assetType": "Dataset",
                    "owner": dataset.owner or "system",
                    "environment": "Production",
                    "status": dataset.type,
                }
            )

        for tool in db.scalars(select(Tool)):
            assets.append(
                {
                    "assetId": tool.tool_id,
                    "name": tool.name,
                    "assetType": "Tool",
                    "owner": "system",
                    "environment": "Production",
                    "status": tool.status,
                }
            )

        for kb in db.scalars(select(KnowledgeBase)):
            assets.append(
                {
                    "assetId": kb.knowledge_base_id,
                    "name": kb.name,
                    "assetType": "KnowledgeBase",
                    "owner": kb.created_by or "system",
                    "environment": "Production",
                    "status": kb.status,
                }
            )

        return assets


inventory_service = InventoryService()
