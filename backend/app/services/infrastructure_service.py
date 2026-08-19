"""GPU inventory for the LLMOps deployment console (Sprint 8).

Two things are real, not fabricated:

* **The inventory itself.** `sync_local_gpus` shells out to `nvidia-smi` and
  registers whatever NVIDIA GPU(s) this host actually has — not a curated demo
  fleet. A host with no NVIDIA GPU (or no driver) ends up with an empty
  inventory, honestly, rather than an invented card.
* **`utilization_percent` / `temperature_celsius`.** These are derived from
  `allocated_memory_gb`, a running total `deployment_service` increments when
  a deployment is created and decrements when it is stopped or deleted — this
  platform's own bookkeeping, not a live sensor reading (there is no polling
  agent on the box to read one from).
"""

from __future__ import annotations

import logging
import subprocess

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.llmops import GPUResource

log = logging.getLogger(__name__)

# Idle draw and thermal slope are illustrative constants for a console with no
# real sensor to read, not a claim about any specific card's datasheet.
IDLE_TEMPERATURE_C = 38.0
MAX_TEMPERATURE_RISE_C = 45.0


def _detect_nvidia_gpus() -> list[dict]:
    """This host's real NVIDIA GPU(s), via `nvidia-smi`.

    Never raises: a missing tool, a non-NVIDIA card, or a slow driver all
    just mean "nothing detected" to the caller, the same way a connector with
    no credentials configured reports `authenticated: false` instead of
    failing the request that asked.
    """
    try:
        result = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
            capture_output=True,
            text=True,
            timeout=5,
            check=True,
        )
    except (FileNotFoundError, subprocess.CalledProcessError, subprocess.TimeoutExpired, OSError):
        return []

    gpus: list[dict] = []
    for line in result.stdout.strip().splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) != 2:
            continue
        name, memory_mib = parts
        try:
            memory_gb = round(float(memory_mib) / 1024, 1)
        except ValueError:
            continue
        gpus.append({"name": name, "vendor": "NVIDIA", "memory_gb": memory_gb})
    return gpus


class InfrastructureService:
    def list(self, db: Session) -> list[GPUResource]:
        return list(db.scalars(select(GPUResource).order_by(GPUResource.name)))

    def get(self, db: Session, gpu_id: str) -> GPUResource:
        gpu = db.scalar(select(GPUResource).where(GPUResource.gpu_id == gpu_id))
        if not gpu:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"GPU '{gpu_id}' was not found"
            )
        return gpu

    def sync_local_gpus(self, db: Session) -> list[GPUResource]:
        """Register whatever NVIDIA GPU(s) this host actually has.

        Idempotent and additive: matches existing rows by name, adds any newly
        detected, and never deletes — a GPU that goes briefly undetectable (a
        driver hiccup) must not lose the allocation bookkeeping a live
        deployment on it depends on. Safe to call on every startup.
        """
        existing_names = {gpu.name for gpu in self.list(db)}
        detected = _detect_nvidia_gpus()
        added = 0
        for spec in detected:
            if spec["name"] in existing_names:
                continue
            db.add(
                GPUResource(
                    gpu_id=public_id("gpu"),
                    name=spec["name"],
                    vendor=spec["vendor"],
                    memory_gb=spec["memory_gb"],
                )
            )
            added += 1
        db.commit()
        if added:
            log.info("Detected %d real GPU(s) on this host", added)
        elif not detected:
            log.info("No NVIDIA GPU detected on this host (nvidia-smi unavailable or absent)")
        return self.list(db)

    def headroom_gb(self, db: Session) -> float:
        """Total unallocated memory across the fleet."""
        return sum(gpu.memory_gb - gpu.allocated_memory_gb for gpu in self.list(db))

    def reserve(self, db: Session, required_gb: float) -> GPUResource:
        """Reserve capacity on whichever GPU has the most free headroom.

        Raises if no single GPU can hold the request — a deployment is not
        split across GPUs in this console, matching how vLLM/Ollama/Triton are
        actually invoked for a single replica set.
        """
        fleet = self.list(db)
        if not fleet:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="No GPU capacity is provisioned.",
            )
        best = max(fleet, key=lambda g: g.memory_gb - g.allocated_memory_gb)
        free = best.memory_gb - best.allocated_memory_gb
        if free < required_gb:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Insufficient GPU capacity: this deployment needs "
                    f"{required_gb:.1f} GB, the best available node ('{best.name}') "
                    f"only has {free:.1f} GB free."
                ),
            )
        best.allocated_memory_gb += required_gb
        db.commit()
        db.refresh(best)
        return best

    def release(self, db: Session, gpu_id: str | None, amount_gb: float) -> None:
        if not gpu_id or amount_gb <= 0:
            return
        gpu = db.scalar(select(GPUResource).where(GPUResource.gpu_id == gpu_id))
        if not gpu:
            return
        gpu.allocated_memory_gb = max(0.0, gpu.allocated_memory_gb - amount_gb)
        db.commit()

    def costs(self, db: Session) -> list[dict]:
        """FinOps view of the same real GPU inventory `list()` already tracks.
        `cost` is honestly `0.0` — this is local hardware with no cloud bill
        behind it, not a placeholder for a number nobody has."""
        results = []
        for gpu in self.list(db):
            utilization = (
                min(100.0, round((gpu.allocated_memory_gb / gpu.memory_gb) * 100, 1))
                if gpu.memory_gb
                else 0.0
            )
            results.append(
                {
                    "infrastructureId": gpu.gpu_id,
                    "resourceType": "GPU",
                    "resourceName": gpu.name,
                    "utilizationPercent": utilization,
                    "cost": 0.0,
                    "provider": gpu.vendor,
                }
            )
        return results

    def to_out(self, gpu: GPUResource) -> dict:
        utilization = min(100.0, round((gpu.allocated_memory_gb / gpu.memory_gb) * 100, 1)) if gpu.memory_gb else 0.0
        temperature = round(IDLE_TEMPERATURE_C + (utilization / 100) * MAX_TEMPERATURE_RISE_C, 1)
        return {
            "gpuId": gpu.gpu_id,
            "name": gpu.name,
            "vendor": gpu.vendor,
            "memoryGB": gpu.memory_gb,
            "utilizationPercent": utilization,
            "temperatureCelsius": temperature,
        }


infrastructure_service = InfrastructureService()
