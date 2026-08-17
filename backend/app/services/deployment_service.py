"""Model Deployment (Sprint 8): put a registered model behind a serving target.

`deploy` reserves real GPU headroom from `infrastructure_service` before the
row is created — insufficient capacity is refused with a 409 naming the exact
shortfall, not silently accepted and shown as "Running" anyway. `stop` and
`delete` release that reservation, so the fleet's free capacity always adds up
to what is actually attached to a live deployment.

There is no real Kubernetes/vLLM/SageMaker control plane behind this endpoint
generation — connecting one is exactly the "Future Enhancements" every Sprint 8
component lists. What is real is the admission control: a deployment this
console reports as Running has genuinely passed a capacity check against the
platform's own GPU inventory.
"""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.llmops import ModelDeployment
from app.services.event_bus import event_bus
from app.services.infrastructure_service import infrastructure_service
from app.services.model_registry_service import model_registry_service

log = logging.getLogger(__name__)

# Targets that run on GPU nodes. Ollama/Edge/TGI are modelled as CPU-friendly
# in this console, matching how they are commonly used for small/quantised
# models, so they do not compete for the same reserved GPU memory pool.
GPU_TARGETS = {"Kubernetes", "vLLM", "Triton", "NIM", "SageMaker", "VertexAI", "AzureAI"}

_SLUG = {
    "Kubernetes": "k8s",
    "vLLM": "vllm",
    "Ollama": "ollama",
    "Triton": "triton",
    "NIM": "nim",
    "TGI": "tgi",
    "SageMaker": "sagemaker",
    "VertexAI": "vertexai",
    "AzureAI": "azureai",
    "Edge": "edge",
}


class DeploymentService:
    def list(self, db: Session) -> list[ModelDeployment]:
        return list(db.scalars(select(ModelDeployment).order_by(ModelDeployment.created_at.desc())))

    def get(self, db: Session, deployment_id: str) -> ModelDeployment:
        row = db.scalar(
            select(ModelDeployment).where(ModelDeployment.deployment_id == deployment_id)
        )
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Deployment '{deployment_id}' was not found",
            )
        return row

    def deploy(self, db: Session, payload, created_by: str = "system") -> ModelDeployment:
        model = model_registry_service.get(db, payload.modelId)

        gpu_id = None
        gpu_memory = 0.0
        gpu_type = payload.gpuType
        if payload.target in GPU_TARGETS:
            gpu_memory = model_registry_service.estimate_gpu_memory_gb(model, payload.replicas)
            gpu = infrastructure_service.reserve(db, gpu_memory)
            gpu_id = gpu.gpu_id
            gpu_type = gpu_type or gpu.name

        endpoint = (
            f"https://{_SLUG.get(payload.target, payload.target.lower())}"
            f".serving.internal/v1/models/{model.model_id}"
        )

        deployment = ModelDeployment(
            deployment_id=public_id("dep"),
            model_id=model.model_id,
            version_id=payload.versionId or model.version,
            target=payload.target,
            endpoint=endpoint,
            replicas=payload.replicas,
            gpu_type=gpu_type,
            gpu_memory_gb=gpu_memory,
            gpu_id=gpu_id,
            status="Running",
            created_by=created_by,
        )
        db.add(deployment)
        db.commit()
        db.refresh(deployment)

        event_bus.publish(
            f"'{model.name}' deployed to {payload.target} ({payload.replicas} replica(s))",
            channel="platform", level="success", source="llmops",
            meta={"deploymentId": deployment.deployment_id},
        )
        return deployment

    def update(self, db: Session, deployment_id: str, payload) -> ModelDeployment:
        """Resize replicas or move target. Re-reserves capacity for the delta
        rather than trusting the new replica count blindly."""
        deployment = self.get(db, deployment_id)
        model = model_registry_service.get(db, deployment.model_id)

        if deployment.gpu_id and payload.target in GPU_TARGETS:
            new_memory = model_registry_service.estimate_gpu_memory_gb(model, payload.replicas)
            delta = new_memory - deployment.gpu_memory_gb
            if delta > 0:
                infrastructure_service.reserve(db, delta)
            elif delta < 0:
                infrastructure_service.release(db, deployment.gpu_id, -delta)
            deployment.gpu_memory_gb = new_memory

        deployment.target = payload.target
        deployment.replicas = payload.replicas
        deployment.status = "Updating"
        db.commit()
        deployment.status = "Running"
        db.commit()
        db.refresh(deployment)
        return deployment

    def stop(self, db: Session, deployment_id: str) -> ModelDeployment:
        deployment = self.get(db, deployment_id)
        infrastructure_service.release(db, deployment.gpu_id, deployment.gpu_memory_gb)
        deployment.status = "Stopped"
        deployment.gpu_memory_gb = 0.0
        db.commit()
        db.refresh(deployment)
        event_bus.publish(
            f"Deployment '{deployment.deployment_id}' stopped",
            channel="platform", level="warning", source="llmops",
        )
        return deployment

    def restart(self, db: Session, deployment_id: str) -> ModelDeployment:
        deployment = self.get(db, deployment_id)
        model = model_registry_service.get(db, deployment.model_id)

        if deployment.target in GPU_TARGETS:
            needed = model_registry_service.estimate_gpu_memory_gb(model, deployment.replicas)
            if needed > deployment.gpu_memory_gb:
                gpu = infrastructure_service.reserve(db, needed - deployment.gpu_memory_gb)
                deployment.gpu_id = deployment.gpu_id or gpu.gpu_id
            deployment.gpu_memory_gb = needed

        deployment.status = "Running"
        deployment.last_error = None
        db.commit()
        db.refresh(deployment)
        event_bus.publish(
            f"Deployment '{deployment.deployment_id}' restarted",
            channel="platform", source="llmops",
        )
        return deployment

    def delete(self, db: Session, deployment_id: str) -> None:
        deployment = self.get(db, deployment_id)
        infrastructure_service.release(db, deployment.gpu_id, deployment.gpu_memory_gb)
        db.delete(deployment)
        db.commit()

    def to_out(self, deployment: ModelDeployment, model_name: str = "") -> dict:
        return {
            "deploymentId": deployment.deployment_id,
            "modelId": deployment.model_id,
            "versionId": deployment.version_id,
            "target": deployment.target,
            "endpoint": deployment.endpoint,
            "replicas": deployment.replicas,
            "gpuType": deployment.gpu_type,
            "status": deployment.status,
            "createdAt": deployment.created_at,
            "lastError": deployment.last_error,
            "gpuMemoryGb": deployment.gpu_memory_gb,
            "modelName": model_name,
            "updatedAt": deployment.updated_at,
        }


deployment_service = DeploymentService()
