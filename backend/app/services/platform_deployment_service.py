"""Deployment orchestration (Sprint 17).

There is exactly one real deployment system in this platform: LLMOps's
`deployment_service` (Sprint 8), which genuinely deploys, stops and restarts
models against real local Ollama capacity. Rather than building a second,
parallel deployment concept nobody would actually use, this module is a
Platform-Engineering-shaped *view and control surface* over that same real
system — `deployments()` derives its rows live from real
`llmops.ModelDeployment` state (see `app/models/platform_engineering.py`'s
module docstring), and `deploy()`/`rollback()` forward to that service's
real `restart()`/`stop()`.

`strategy` is honestly `"Rolling"` for every row — Blue/Green, Canary and
Recreate are not implemented by anything this platform can actually do, so
claiming one would be fabricating a capability. `environment` is likewise a
documented default (`"Production"`) rather than a measured value: nothing
upstream tracks which environment a model deployment targets.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.llmops import AIModel, ModelDeployment
from app.services.deployment_service import deployment_service

_STATUS_MAP = {
    "Deploying": "Deploying",
    "Running": "Running",
    "Stopped": "RolledBack",
    "Failed": "Failed",
    "Updating": "Deploying",
}


class PlatformDeploymentService:
    def deployments(self, db: Session) -> list[dict]:
        models = {m.model_id: m for m in db.scalars(select(AIModel))}
        rows = list(db.scalars(select(ModelDeployment).order_by(ModelDeployment.created_at.desc())))
        out = []
        for d in rows:
            model = models.get(d.model_id)
            out.append(
                {
                    "deploymentId": d.deployment_id,
                    "application": model.name if model else d.model_id,
                    "environment": "Production",
                    "strategy": "Rolling",
                    "status": _STATUS_MAP.get(d.status, "Pending"),
                    "version": d.version_id or "1.0.0",
                    "deployedBy": d.created_by,
                    "deployedAt": d.created_at,
                }
            )
        return out

    def deploy(self, db: Session, deployment_id: str) -> dict:
        """The real action available for "(re)deploy": restart the real
        underlying model deployment."""
        deployment_service.restart(db, deployment_id)
        return self._one(db, deployment_id)

    def rollback(self, db: Session, deployment_id: str) -> dict:
        """The real action available for "rollback": stop the real
        underlying model deployment — there is no prior version to revert
        to, since this platform does not version model deployments."""
        deployment_service.stop(db, deployment_id)
        return self._one(db, deployment_id)

    def _one(self, db: Session, deployment_id: str) -> dict:
        for row in self.deployments(db):
            if row["deploymentId"] == deployment_id:
                return row
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Deployment '{deployment_id}' was not found"
        )


platform_deployment_service = PlatformDeploymentService()
