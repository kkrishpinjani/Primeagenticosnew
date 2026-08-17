"""Prompt Analytics (Sprint 9).

Computed live from real `PromptExecution` and `PromptTest` rows, per prompt
— not a seeded or cached table, the same rule LLMOps' benchmark leaderboard
follows. A prompt with no executions yet simply doesn't appear; there is
nothing real to report about it.
"""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.promptstudio import Prompt, PromptExecution, PromptTest

log = logging.getLogger(__name__)


class PromptAnalyticsService:
    def analytics(self, db: Session) -> list[dict]:
        prompts = {p.prompt_id: p for p in db.scalars(select(Prompt))}
        executions = list(db.scalars(select(PromptExecution)))
        tests = list(db.scalars(select(PromptTest)))

        runs_by_prompt: dict[str, list[PromptExecution]] = {}
        for run in executions:
            runs_by_prompt.setdefault(run.prompt_id, []).append(run)

        tests_by_prompt: dict[str, list[PromptTest]] = {}
        for test in tests:
            tests_by_prompt.setdefault(test.prompt_id, []).append(test)

        out: list[dict] = []
        for prompt_id, runs in runs_by_prompt.items():
            total = len(runs)
            succeeded = [r for r in runs if r.success]
            avg_latency = round(sum(r.latency_ms for r in runs) / total) if total else 0
            avg_cost = round(sum(r.cost for r in runs) / total, 4) if total else 0.0
            avg_tokens = round(sum(r.total_tokens for r in runs) / total) if total else 0
            success_rate = round((len(succeeded) / total) * 100, 1) if total else 0.0

            prompt_tests = tests_by_prompt.get(prompt_id, [])
            # No rating UI exists yet — the Library only bookmarks, it never
            # collects a star rating — so this reports the real test pass
            # rate rescaled to 0-5, the closest genuine signal available,
            # rather than a fabricated star count.
            rating = (
                round((sum(t.score for t in prompt_tests) / len(prompt_tests)) / 20, 1)
                if prompt_tests
                else 0.0
            )

            out.append(
                {
                    "promptId": prompt_id,
                    "promptName": prompts[prompt_id].name if prompt_id in prompts else prompt_id,
                    "executions": total,
                    "averageLatencyMs": avg_latency,
                    "averageCost": avg_cost,
                    "successRate": success_rate,
                    "averageTokens": avg_tokens,
                    "userRating": rating,
                }
            )

        out.sort(key=lambda row: -row["executions"])
        return out


prompt_analytics_service = PromptAnalyticsService()
