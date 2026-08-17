"""Model Registry (Sprint 8): register, update, delete AI models.

The registry is the catalogue every other LLMOps domain points at by
`modelId` — a deployment, an experiment and an evaluation run all reference
one. Deleting a model that is still deployed or mid-experiment would leave
those rows pointing at nothing, so `delete` refuses it rather than cascading
silently; an operator retires a deployment first, same as Sprint 7 requires a
connector to be uninstalled before its webhooks are.
"""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.llmops import AIModel, Experiment, ModelDeployment
from app.services.event_bus import event_bus

log = logging.getLogger(__name__)


class ModelRegistryService:
    def list(self, db: Session) -> list[AIModel]:
        return list(db.scalars(select(AIModel).order_by(AIModel.created_at.desc())))

    def get(self, db: Session, model_id: str) -> AIModel:
        model = db.scalar(select(AIModel).where(AIModel.model_id == model_id))
        if not model:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Model '{model_id}' was not found"
            )
        return model

    def register(self, db: Session, payload, created_by: str = "system") -> AIModel:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A model needs a name."
            )
        model = AIModel(
            model_id=public_id("model"),
            name=payload.name.strip(),
            provider=payload.provider,
            family=payload.family,
            type=payload.type,
            version=payload.version or "1.0.0",
            description=payload.description,
            context_window=payload.contextWindow,
            parameter_count=payload.parameterCount,
            license=payload.license,
            owner=payload.owner or created_by,
            tags=payload.tags,
        )
        db.add(model)
        db.commit()
        db.refresh(model)
        event_bus.publish(
            f"Model '{model.name}' registered", channel="platform", source="llmops",
            meta={"modelId": model.model_id},
        )
        return model

    def update(self, db: Session, model_id: str, payload) -> AIModel:
        model = self.get(db, model_id)
        if (payload.name or "").strip():
            model.name = payload.name.strip()
        model.provider = payload.provider
        model.family = payload.family
        model.type = payload.type
        if payload.version:
            model.version = payload.version
        model.description = payload.description
        model.context_window = payload.contextWindow
        model.parameter_count = payload.parameterCount
        model.license = payload.license
        if payload.owner:
            model.owner = payload.owner
        model.tags = payload.tags
        db.commit()
        db.refresh(model)
        return model

    def delete(self, db: Session, model_id: str) -> None:
        model = self.get(db, model_id)

        blocking_deployment = db.scalar(
            select(ModelDeployment).where(
                ModelDeployment.model_id == model_id, ModelDeployment.status != "Stopped"
            )
        )
        if blocking_deployment:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"'{model.name}' has an active deployment "
                    f"('{blocking_deployment.deployment_id}'). Stop it before deleting the model."
                ),
            )
        running_experiment = db.scalar(
            select(Experiment).where(
                Experiment.model_id == model_id, Experiment.status == "Running"
            )
        )
        if running_experiment:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"'{model.name}' has a running experiment. Stop it before deleting the model.",
            )

        db.delete(model)
        db.commit()
        event_bus.publish(
            f"Model '{model.name}' deleted", channel="platform", level="warning", source="llmops"
        )

    def estimate_gpu_memory_gb(self, model: AIModel, replicas: int) -> float:
        """A parameter-count heuristic used by `deployment_service` to reserve
        real GPU headroom before a deployment is created — not a claim about
        exact serving requirements, which vary by quantisation and runtime."""
        raw = (model.parameter_count or "").strip().upper().rstrip("B")
        try:
            billions = float(raw) if raw else 7.0
        except ValueError:
            billions = 7.0
        # ~2 bytes/param (fp16) plus ~20% overhead for KV cache and activations.
        per_replica = max(billions * 2.0 * 1.2, 4.0)
        return round(per_replica * max(replicas, 1), 1)

    def to_out(self, model: AIModel) -> dict:
        return {
            "modelId": model.model_id,
            "name": model.name,
            "provider": model.provider,
            "family": model.family,
            "type": model.type,
            "version": model.version,
            "description": model.description,
            "contextWindow": model.context_window,
            "parameterCount": model.parameter_count,
            "license": model.license,
            "owner": model.owner,
            "tags": model.tags or [],
            "createdAt": model.created_at,
            "updatedAt": model.updated_at,
        }


model_registry_service = ModelRegistryService()
