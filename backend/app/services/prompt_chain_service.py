"""Prompt Chain metadata and execution (Sprint 9 + real chain execution).

A chain is metadata (name, description, version, owner) plus an ordered list
of `PromptChainStep`s, each referencing an existing Studio `Prompt`. Visual
node/edge composition (React Flow) and non-Prompt node types (RAG, Tool,
Agent, Condition, Loop, Memory) are still out of scope — see
`app/models/promptstudio.py`'s module docstring — but a chain of `Prompt`
steps genuinely executes: `execute` sends each step's real prompt content to
a real local Ollama model in order, threading each step's actual response
into the next step's input, exactly like a human relay-typing one prompt's
answer into the next one's input box. Nothing here is simulated — a chain
with 3 steps makes 3 real Ollama calls.
"""

from __future__ import annotations

import logging
import time

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.promptstudio import Prompt, PromptChain, PromptChainRun, PromptChainStep
from app.services.event_bus import event_bus
from app.services.prompt_execution_service import call_ollama, require_local_model

log = logging.getLogger(__name__)


class PromptChainService:
    # ------------------------------------------------------------- Chains
    def list(self, db: Session) -> list[PromptChain]:
        return list(db.scalars(select(PromptChain).order_by(PromptChain.created_at.desc())))

    def get(self, db: Session, chain_id: str) -> PromptChain:
        row = db.scalar(select(PromptChain).where(PromptChain.chain_id == chain_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Prompt chain '{chain_id}' was not found",
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> PromptChain:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A prompt chain needs a name.",
            )
        chain = PromptChain(
            chain_id=public_id("chain"),
            name=payload.name.strip(),
            description=payload.description,
            version=payload.version or "1.0.0",
            owner=payload.owner or created_by,
        )
        db.add(chain)
        db.commit()
        db.refresh(chain)
        event_bus.publish(
            f"Prompt chain '{chain.name}' created", channel="platform", source="promptstudio"
        )
        return chain

    def update(self, db: Session, chain_id: str, payload) -> PromptChain:
        chain = self.get(db, chain_id)
        if (payload.name or "").strip():
            chain.name = payload.name.strip()
        chain.description = payload.description
        if payload.version:
            chain.version = payload.version
        if payload.owner:
            chain.owner = payload.owner
        db.commit()
        db.refresh(chain)
        return chain

    def delete(self, db: Session, chain_id: str) -> None:
        chain = self.get(db, chain_id)
        for step in db.scalars(select(PromptChainStep).where(PromptChainStep.chain_id == chain_id)):
            db.delete(step)
        for run in db.scalars(select(PromptChainRun).where(PromptChainRun.chain_id == chain_id)):
            db.delete(run)
        db.delete(chain)
        db.commit()

    def to_out(self, chain: PromptChain) -> dict:
        return {
            "chainId": chain.chain_id,
            "name": chain.name,
            "description": chain.description,
            "version": chain.version,
            "owner": chain.owner,
            "createdAt": chain.created_at,
        }

    # -------------------------------------------------------------- Steps
    def list_steps(self, db: Session, chain_id: str) -> list[PromptChainStep]:
        self.get(db, chain_id)
        return list(
            db.scalars(
                select(PromptChainStep)
                .where(PromptChainStep.chain_id == chain_id)
                .order_by(PromptChainStep.order)
            )
        )

    def add_step(self, db: Session, chain_id: str, payload, created_by: str = "system") -> PromptChainStep:
        self.get(db, chain_id)
        prompt = db.scalar(select(Prompt).where(Prompt.prompt_id == payload.promptId))
        if not prompt:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Prompt '{payload.promptId}' was not found",
            )
        existing = self.list_steps(db, chain_id)
        step = PromptChainStep(
            step_id=public_id("step"),
            chain_id=chain_id,
            prompt_id=payload.promptId,
            order=len(existing),
            label=payload.label or prompt.name,
        )
        db.add(step)
        db.commit()
        db.refresh(step)
        return step

    def remove_step(self, db: Session, chain_id: str, step_id: str) -> None:
        step = db.scalar(
            select(PromptChainStep).where(
                PromptChainStep.chain_id == chain_id, PromptChainStep.step_id == step_id
            )
        )
        if not step:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Step '{step_id}' was not found"
            )
        db.delete(step)
        db.commit()
        # Close the gap so `order` stays a dense 0..n-1 sequence.
        remaining = self.list_steps(db, chain_id)
        for index, row in enumerate(remaining):
            row.order = index
        db.commit()

    def reorder_steps(self, db: Session, chain_id: str, step_ids: list[str]) -> list[PromptChainStep]:
        steps = {s.step_id: s for s in self.list_steps(db, chain_id)}
        if set(step_ids) != set(steps.keys()):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="The reorder list must contain exactly this chain's current steps.",
            )
        for index, step_id in enumerate(step_ids):
            steps[step_id].order = index
        db.commit()
        return self.list_steps(db, chain_id)

    def step_out(self, step: PromptChainStep, prompt_name: str = "") -> dict:
        return {
            "stepId": step.step_id,
            "chainId": step.chain_id,
            "promptId": step.prompt_id,
            "order": step.order,
            "label": step.label,
            "promptName": prompt_name,
        }

    # ----------------------------------------------------------- Execution
    def execute(self, db: Session, chain_id: str, payload, created_by: str = "system") -> PromptChainRun:
        chain = self.get(db, chain_id)
        steps = self.list_steps(db, chain_id)
        if not steps:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Chain '{chain.name}' has no steps. Add at least one prompt step first.",
            )
        model = require_local_model(db, payload.modelId)

        current_input = (payload.input or "").strip()
        trace: list[dict] = []
        total_latency = 0
        total_tokens = 0

        for step in steps:
            prompt = db.scalar(select(Prompt).where(Prompt.prompt_id == step.prompt_id))
            if not prompt:
                # The referenced prompt was deleted after the step was added —
                # a real failure mode, reported honestly rather than skipped.
                run = self._save_failed_run(
                    db, chain_id, model.model_id, payload.input,
                    f"Step '{step.label}' references prompt '{step.prompt_id}', which no longer exists.",
                )
                return run

            step_input = f"{prompt.content}\n\n{current_input}" if prompt.content and current_input else (prompt.content or current_input)
            started = time.perf_counter()
            try:
                result = call_ollama(model.name, step_input)
            except HTTPException as exc:
                run = self._save_failed_run(
                    db, chain_id, model.model_id, payload.input, str(exc.detail), trace, total_latency, total_tokens,
                )
                return run
            elapsed = int((time.perf_counter() - started) * 1000)
            output = (result.get("response") or "").strip()
            tokens = int(result.get("prompt_eval_count") or 0) + int(result.get("eval_count") or 0)

            trace.append(
                {
                    "stepId": step.step_id,
                    "promptId": step.prompt_id,
                    "promptName": prompt.name,
                    "input": step_input,
                    "output": output,
                    "latencyMs": elapsed,
                    "tokens": tokens,
                }
            )
            total_latency += elapsed
            total_tokens += tokens
            # This step's real output becomes the next step's real input —
            # the actual chaining, not a simulated hand-off.
            current_input = output

        run = PromptChainRun(
            run_id=public_id("crun"),
            chain_id=chain_id,
            model_id=model.model_id,
            input=payload.input,
            steps=trace,
            final_output=current_input,
            total_latency_ms=total_latency,
            total_tokens=total_tokens,
            success=True,
        )
        db.add(run)
        db.commit()
        db.refresh(run)
        event_bus.publish(
            f"Chain '{chain.name}' executed — {len(steps)} step(s), {total_latency}ms",
            channel="platform", source="promptstudio", meta={"runId": run.run_id},
        )
        return run

    def _save_failed_run(
        self, db: Session, chain_id: str, model_id: str, original_input: str, error: str,
        trace: list[dict] | None = None, total_latency: int = 0, total_tokens: int = 0,
    ) -> PromptChainRun:
        run = PromptChainRun(
            run_id=public_id("crun"),
            chain_id=chain_id,
            model_id=model_id,
            input=original_input,
            steps=trace or [],
            final_output="",
            total_latency_ms=total_latency,
            total_tokens=total_tokens,
            success=False,
            error=error,
        )
        db.add(run)
        db.commit()
        db.refresh(run)
        return run

    def list_runs(self, db: Session, chain_id: str) -> list[PromptChainRun]:
        self.get(db, chain_id)
        return list(
            db.scalars(
                select(PromptChainRun)
                .where(PromptChainRun.chain_id == chain_id)
                .order_by(PromptChainRun.executed_at.desc())
            )
        )

    def run_out(self, run: PromptChainRun) -> dict:
        return {
            "runId": run.run_id,
            "chainId": run.chain_id,
            "modelId": run.model_id,
            "input": run.input,
            "steps": run.steps or [],
            "finalOutput": run.final_output,
            "totalLatencyMs": run.total_latency_ms,
            "totalTokens": run.total_tokens,
            "success": run.success,
            "error": run.error,
            "executedAt": run.executed_at,
        }


prompt_chain_service = PromptChainService()
