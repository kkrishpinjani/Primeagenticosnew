"""Prompt Testing (Sprint 9).

A real graded run: the prompt's content is sent to the model's actual
Ollama endpoint and the response graded against `expectedOutput` with the
same case-insensitive substring rule `evaluation_service` uses for LLMOps
dataset records — one grading rule across the platform, not two different
ones for the same underlying check.
"""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.promptstudio import Prompt, PromptTest
from app.services.event_bus import event_bus
from app.services.prompt_execution_service import call_ollama, require_local_model

log = logging.getLogger(__name__)


class PromptTestService:
    def list(self, db: Session) -> list[PromptTest]:
        return list(db.scalars(select(PromptTest).order_by(PromptTest.created_at.desc())))

    def run(self, db: Session, payload) -> PromptTest:
        prompt = db.scalar(select(Prompt).where(Prompt.prompt_id == payload.promptId))
        if not prompt:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Prompt '{payload.promptId}' was not found",
            )
        if not prompt.content.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Prompt '{prompt.name}' has no content to test.",
            )
        model = require_local_model(db, payload.modelId)

        result = call_ollama(model.name, prompt.content)
        actual = (result.get("response") or "").strip()

        expected = (payload.expectedOutput or "").strip()
        passed = (expected.lower() in actual.lower()) if expected else bool(actual)
        score = 100.0 if passed else 0.0

        test = PromptTest(
            test_id=public_id("ptest"),
            prompt_id=prompt.prompt_id,
            model_id=model.model_id,
            expected_output=expected,
            actual_output=actual,
            passed=passed,
            score=score,
        )
        db.add(test)
        db.commit()
        db.refresh(test)
        event_bus.publish(
            f"Test run for '{prompt.name}' — {'passed' if passed else 'failed'}",
            channel="platform", source="promptstudio",
        )
        return test

    def to_out(self, test: PromptTest) -> dict:
        return {
            "testId": test.test_id,
            "promptId": test.prompt_id,
            "modelId": test.model_id,
            "expectedOutput": test.expected_output,
            "actualOutput": test.actual_output,
            "passed": test.passed,
            "score": test.score,
            "createdAt": test.created_at,
        }


prompt_test_service = PromptTestService()
