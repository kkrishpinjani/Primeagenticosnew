"""AI Evaluation & Benchmarking Center. Sprint 11.

Routes live under `/api/v1/eval-center/*` — see `app/models/eval_center.py`'s
module docstring for why this stays off the `/api/v1/evaluation/*` prefix
Sprint 4/5's knowledge-retrieval evaluation already owns.
"""

from app.services.eval_benchmark_service import eval_benchmark_service
from app.services.eval_dataset_service import eval_dataset_service
from app.services.eval_experiment_service import eval_experiment_service
from app.services.eval_leaderboard_service import eval_leaderboard_service
from app.services.eval_runner_service import eval_runner_service
from app.services.eval_scorecard_service import eval_scorecard_service
from core.db import ServiceView
from rest_framework.response import Response


def _actor(request) -> str:
    return getattr(request.user, "full_name", None) or getattr(request.user, "email", None) or "operator"


# ----------------------------------------------------------------- Dashboard
class EvalDashboardView(ServiceView):
    def get(self, request):
        return Response(eval_leaderboard_service.dashboard(self.db))


# ------------------------------------------------------------------ Datasets
class EvalDatasetListView(ServiceView):
    def get(self, request):
        datasets = eval_dataset_service.list(self.db)
        return Response({"datasets": [eval_dataset_service.to_out(d) for d in datasets]})

    def post(self, request):
        dataset = eval_dataset_service.create(self.db, request.data, created_by=_actor(request))
        return Response(eval_dataset_service.to_out(dataset), status=201)


class EvalDatasetDetailView(ServiceView):
    def get(self, request, dataset_id):
        return Response(eval_dataset_service.to_out(eval_dataset_service.get(self.db, dataset_id)))

    def put(self, request, dataset_id):
        dataset = eval_dataset_service.update(self.db, dataset_id, request.data)
        return Response(eval_dataset_service.to_out(dataset))

    def delete(self, request, dataset_id):
        eval_dataset_service.delete(self.db, dataset_id)
        return Response(status=204)


# ----------------------------------------------------------------------- Runs
class EvalRunListView(ServiceView):
    def get(self, request):
        runs = eval_runner_service.list(self.db)
        return Response({"runs": [eval_runner_service.to_out(r) for r in runs]})

    def post(self, request):
        run = eval_runner_service.execute(self.db, request.data, created_by=_actor(request))
        return Response(eval_runner_service.to_out(run), status=201)


class EvalRunDetailView(ServiceView):
    def get(self, request, run_id):
        return Response(eval_runner_service.to_out(eval_runner_service.get(self.db, run_id)))


class EvalRunCancelView(ServiceView):
    def post(self, request, run_id):
        run = eval_runner_service.cancel(self.db, run_id)
        return Response(eval_runner_service.to_out(run))


class EvalRunScorecardView(ServiceView):
    def get(self, request, run_id):
        scorecard = eval_scorecard_service.get_by_run(self.db, run_id)
        return Response(eval_scorecard_service.to_out(scorecard))


# ----------------------------------------------------------------- Benchmarks
class EvalBenchmarkListView(ServiceView):
    def get(self, request):
        benchmarks = eval_benchmark_service.list(self.db)
        return Response({"benchmarks": [eval_benchmark_service.to_out(b) for b in benchmarks]})


class EvalBenchmarkResultsView(ServiceView):
    def get(self, request, benchmark_id):
        return Response({"results": eval_benchmark_service.results(self.db, benchmark_id)})


# --------------------------------------------------------------- Experiments
class EvalExperimentListView(ServiceView):
    def get(self, request):
        experiments = eval_experiment_service.list(self.db)
        return Response({"experiments": [eval_experiment_service.to_out(e) for e in experiments]})


# ----------------------------------------------------------------- Scorecards
class EvalScorecardListView(ServiceView):
    def get(self, request):
        scorecards = eval_scorecard_service.list(self.db)
        return Response({"scorecards": [eval_scorecard_service.to_out(s) for s in scorecards]})


# ---------------------------------------------------------------- Leaderboard
class EvalLeaderboardView(ServiceView):
    def get(self, request):
        return Response({"entries": eval_leaderboard_service.entries(self.db)})


# -------------------------------------------------------------------- Reports
class EvalReportListView(ServiceView):
    def get(self, request):
        reports = eval_scorecard_service.list_reports(self.db)
        return Response({"reports": [eval_scorecard_service.report_out(r) for r in reports]})


class EvalReportDetailView(ServiceView):
    def get(self, request, report_id):
        return Response(eval_scorecard_service.report_out(eval_scorecard_service.get_report(self.db, report_id)))


class EvalReportExportView(ServiceView):
    def get(self, request, report_id):
        return Response(eval_scorecard_service.export_report(self.db, report_id))


# --------------------------------------------------------------------- Search
class EvalSearchView(ServiceView):
    def get(self, request):
        query = (request.query_params.get("q") or "").strip().lower()
        if not query:
            return Response({"datasets": [], "runs": []})
        datasets = [
            eval_dataset_service.to_out(d)
            for d in eval_dataset_service.list(self.db)
            if query in d.name.lower() or query in d.domain.lower()
        ][:25]
        runs = [
            eval_runner_service.to_out(r)
            for r in eval_runner_service.list(self.db)
            if query in r.name.lower() or query in r.model.lower()
        ][:25]
        return Response({"datasets": datasets, "runs": runs})
