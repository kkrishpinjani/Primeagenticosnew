"""Model cards (Sprint 12) — derived live from a real registered `llmops.AIModel`
plus that model's real `llmops.EvaluationRun` history, never stored as their
own copy. `evaluationSummary` is a genuinely computed sentence, not filler:
it reports the real number of evaluation runs and their real mean accuracy,
or honestly says none have run yet."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.llmops import AIModel, EvaluationRun


class ModelCardService:
    def cards(self, db: Session) -> list[dict]:
        models = list(db.scalars(select(AIModel)))
        runs = list(db.scalars(select(EvaluationRun)))

        cards: list[dict] = []
        for model in models:
            model_runs = [r for r in runs if r.model_id == model.model_id]
            if model_runs:
                mean_accuracy = round(sum(r.accuracy for r in model_runs) / len(model_runs), 1)
                summary = (
                    f"{len(model_runs)} evaluation run(s) recorded; "
                    f"mean accuracy {mean_accuracy}%."
                )
            else:
                summary = "No evaluation runs recorded yet."

            training_data = (
                "Served locally via Ollama; no external training data disclosed."
                if model.owner == "local-ollama"
                else "Not disclosed by provider."
            )

            cards.append(
                {
                    "modelCardId": model.model_id,
                    "model": model.name,
                    "provider": model.provider,
                    "version": model.version,
                    "intendedUse": f"General-purpose {model.type.lower()} inference ({model.family}).",
                    "limitations": "Not independently red-teamed; verify accuracy before production use.",
                    "trainingData": training_data,
                    "evaluationSummary": summary,
                }
            )
        return cards


model_card_service = ModelCardService()
