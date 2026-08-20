"""Executive AI Experimentation & Research dashboard (Sprint 18). Every
figure is real and derived live from the other Sprint 18 services."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.services.ab_testing_service import ab_testing_service
from app.services.research_experiment_service import research_experiment_service
from app.services.research_run_service import research_run_service


class ResearchDashboardService:
    def dashboard(self, db: Session) -> dict:
        experiments = research_experiment_service.list(db)
        tests = ab_testing_service.list(db)
        runs = research_run_service.list(db)

        active = sum(1 for e in experiments if e.status in ("Queued", "Running"))
        completed = sum(1 for e in experiments if e.status == "Completed")
        failed = sum(1 for e in experiments if e.status == "Failed")
        running = sum(1 for e in experiments if e.status == "Running")
        active_tests = sum(1 for t in tests if t.status == "Running")

        best_accuracy = max((r.accuracy for r in runs), default=0.0)
        finished = completed + failed
        success_rate = round((completed / finished) * 100, 1) if finished else 100.0

        return {
            "activeExperiments": active,
            "completedExperiments": completed,
            "runningExperiments": running,
            "activeABTests": active_tests,
            "bestAccuracy": round(best_accuracy, 1),
            "averageSuccessRate": success_rate,
        }


research_dashboard_service = ResearchDashboardService()
