"""Prompt experimentation (Sprint 18) — derived live from real
`promptstudio.Prompt` and `PromptExecution` rows, never duplicated into a
table of its own (same "derive, don't duplicate" reasoning
`app/models/research.py`'s module docstring documents). `score` is a real
success rate — the real fraction of that prompt's real executions that
actually succeeded, times 100 — not a fabricated quality metric; `tokenUsage`
and `averageLatencyMs` are real sums/averages over that same real execution
history.
"""

from __future__ import annotations

from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.promptstudio import Prompt, PromptExecution


class PromptExperimentService:
    def variants(self, db: Session) -> list[dict]:
        prompts = list(db.scalars(select(Prompt)))
        executions_by_prompt: dict[str, list[PromptExecution]] = defaultdict(list)
        for execution in db.scalars(select(PromptExecution)):
            executions_by_prompt[execution.prompt_id].append(execution)

        out = []
        for prompt in prompts:
            executions = executions_by_prompt.get(prompt.prompt_id, [])
            if executions:
                score = round(sum(1 for e in executions if e.success) / len(executions) * 100, 1)
                token_usage = sum(e.total_tokens for e in executions)
                average_latency = round(sum(e.latency_ms for e in executions) / len(executions))
            else:
                score = 0.0
                token_usage = 0
                average_latency = 0

            out.append(
                {
                    "promptId": prompt.prompt_id,
                    "experimentId": "",
                    "version": prompt.version,
                    "promptText": prompt.content,
                    "score": score,
                    "tokenUsage": token_usage,
                    "averageLatencyMs": average_latency,
                }
            )
        out.sort(key=lambda v: v["score"], reverse=True)
        return out


prompt_experiment_service = PromptExperimentService()
