"""Kubernetes / cluster operations (Sprint 17).

There is no Kubernetes API behind this console — this platform runs its real
AI workloads directly against local Ollama and whatever real GPUs
`infrastructure_service` has detected via `nvidia-smi`. Rather than
fabricating a multi-node cluster with invented namespaces and pods, this
service reports the local runtime honestly, as one "cluster" that is really
this machine: real GPU count from `llmops.GPUResource`, a real `podCount`
proxy (the count of currently-Running real `llmops.ModelDeployment` rows —
the real workloads actually being served), and `health` from a real Ollama
reachability check. `cpuUtilization`/`memoryUtilization` are honestly `0.0`
— no host metrics collector (Prometheus, cAdvisor, ...) is wired up to
measure them, and reporting a random number would be worse than reporting
none. `namespaceCount` is honestly `0` for the same reason: Kubernetes
namespaces do not exist here.
"""

from __future__ import annotations

import logging

import httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.llmops import ModelDeployment
from app.services.infrastructure_service import infrastructure_service

log = logging.getLogger(__name__)


def _ollama_reachable() -> bool:
    try:
        response = httpx.get(f"{settings.OLLAMA_BASE_URL}/api/tags", timeout=3.0)
        return response.status_code == 200
    except (httpx.HTTPError, OSError) as exc:
        log.info("Ollama unreachable: %s", exc)
        return False


class KubernetesService:
    def clusters(self, db: Session) -> list[dict]:
        gpus = infrastructure_service.list(db)
        gpu_count = len(gpus)
        running_pods = db.scalar(
            select(func.count(ModelDeployment.id)).where(ModelDeployment.status == "Running")
        ) or 0
        reachable = _ollama_reachable()

        if reachable:
            health = "Healthy"
        elif running_pods > 0:
            health = "Warning"
        else:
            health = "Critical"

        return [
            {
                "clusterId": "cluster_local_runtime",
                "name": "Local Runtime",
                "provider": "Ollama (self-hosted)",
                "version": "n/a",
                # One real node: this machine. No multi-node scheduler exists here.
                "nodeCount": 1,
                "namespaceCount": 0,
                "podCount": running_pods,
                "gpuNodes": gpu_count,
                "cpuUtilization": 0.0,
                "memoryUtilization": 0.0,
                "health": health,
            }
        ]

    def refresh(self, db: Session) -> list[dict]:
        """"Refreshing" re-runs the same real detection this already does on
        every read — real GPU inventory sync plus a fresh Ollama reachability
        probe — there is no separate cached state to invalidate."""
        infrastructure_service.sync_local_gpus(db)
        return self.clusters(db)


kubernetes_service = KubernetesService()
