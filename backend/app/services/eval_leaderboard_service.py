"""Evaluation Leaderboard & Dashboard (Sprint 11).

Nothing here is a stored ranking. `entries()` aggregates real `EvalRun` +
`QualityScorecard` rows (grouped by model or by prompt version), real
`BenchmarkResult` rows and real `EvalExperiment` outcomes, live, on every
call — the same reasoning that keeps `llmops.evaluation_service.benchmarks()`
and Sprint 10's dashboard from caching a number that could go stale the
moment a better run lands.
"""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.eval_center import EvalExperiment, EvalRun, EvaluationDataset, QualityScorecard
from app.models.runtime import RuntimeAlert
from app.services.eval_benchmark_service import eval_benchmark_service
from app.services.model_registry_service import model_registry_service


def _trend(scores: list[float]) -> str:
    """Up/Down against the immediately preceding run for this group — Stable
    when there isn't a second data point yet to compare against, an honest
    default rather than a guessed direction."""
    if len(scores) < 2:
        return "Stable"
    latest, previous = scores[-1], scores[-2]
    if latest - previous > 1:
        return "Up"
    if previous - latest > 1:
        return "Down"
    return "Stable"


def _rank(rows: list[dict]) -> list[dict]:
    rows.sort(key=lambda r: -r["score"])
    for i, row in enumerate(rows, start=1):
        row["rank"] = i
    return rows


class EvalLeaderboardService:
    def _run_scorecards(self, db: Session) -> list[tuple[EvalRun, QualityScorecard]]:
        rows = db.execute(
            select(EvalRun, QualityScorecard)
            .join(QualityScorecard, QualityScorecard.evaluation_run_id == EvalRun.run_id)
            .where(EvalRun.status == "Completed")
            .order_by(EvalRun.started_at.asc())
        ).all()
        return [(run, scorecard) for run, scorecard in rows]

    def entries(self, db: Session) -> list[dict]:
        pairs = self._run_scorecards(db)
        model_names = {m.model_id: m.name for m in model_registry_service.list(db)}

        by_model: dict[str, list[float]] = {}
        for run, scorecard in pairs:
            by_model.setdefault(run.model, []).append(scorecard.overall_score)
        model_rows = [
            {
                "name": model_names.get(model_id, model_id),
                "category": "Model",
                "score": round(sum(scores) / len(scores), 1),
                "trend": _trend(scores),
            }
            for model_id, scores in by_model.items()
        ]

        by_prompt: dict[str, list[float]] = {}
        for run, scorecard in pairs:
            if not run.prompt_version:
                continue
            by_prompt.setdefault(run.prompt_version, []).append(scorecard.overall_score)
        prompt_rows = [
            {
                "name": version_id,
                "category": "Prompt Version",
                "score": round(sum(scores) / len(scores), 1),
                "trend": _trend(scores),
            }
            for version_id, scores in by_prompt.items()
        ]

        benchmark_names = {b.benchmark_id: b.name for b in eval_benchmark_service.list(db)}
        benchmark_rows = [
            {
                "name": benchmark_names.get(result["benchmarkId"], result["benchmarkId"]),
                "category": "Benchmark",
                "score": result["score"],
                "trend": "Stable",
            }
            for result in eval_benchmark_service.results(db)
            if result["rank"] == 1
        ]

        experiment_rows: list[dict] = []
        experiments = db.scalars(
            select(EvalExperiment).order_by(EvalExperiment.created_at.desc()).limit(50)
        )
        scorecard_by_run = {run.run_id: scorecard for run, scorecard in pairs}
        for experiment in experiments:
            scorecard = scorecard_by_run.get(experiment.run_id or "")
            if not scorecard:
                continue
            experiment_rows.append(
                {
                    "name": experiment.name,
                    "category": "Experiment",
                    "score": scorecard.overall_score,
                    "trend": "Stable",
                }
            )

        return _rank(model_rows) + _rank(prompt_rows) + _rank(benchmark_rows) + _rank(experiment_rows)

    def dashboard(self, db: Session) -> dict:
        active_runs = (
            db.scalar(
                select(func.count())
                .select_from(EvalRun)
                .where(EvalRun.status.in_(("Pending", "Running")))
            )
            or 0
        )
        dataset_count = db.scalar(select(func.count()).select_from(EvaluationDataset)) or 0
        experiment_count = db.scalar(select(func.count()).select_from(EvalExperiment)) or 0

        scores = [scorecard.overall_score for _run, scorecard in self._run_scorecards(db)]
        average_score = round(sum(scores) / len(scores), 1) if scores else 0.0

        regression_alerts = (
            db.scalar(
                select(func.count())
                .select_from(RuntimeAlert)
                .where(
                    RuntimeAlert.source == "eval_runner_service",
                    RuntimeAlert.acknowledged.is_(False),
                )
            )
            or 0
        )

        return {
            "activeRuns": active_runs,
            "datasets": dataset_count,
            "experiments": experiment_count,
            "averageScore": average_score,
            "regressionAlerts": regression_alerts,
            "benchmarkCoverage": eval_benchmark_service.coverage_percent(db),
        }


eval_leaderboard_service = EvalLeaderboardService()
