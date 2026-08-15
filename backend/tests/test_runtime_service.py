"""Runtime Operations: observability, metrics, alerts and retry."""

from datetime import UTC, datetime, timedelta

import pytest
from app.core.errors import HTTPException

from app.models.agent import public_id
from app.models.runtime import RuntimeAlert
from app.models.workflow import Approval, WorkflowRun
from app.services.runtime_service import LONG_RUNNING_MINUTES, runtime_service
from app.services.workflow_executor import workflow_executor


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class TestObservability:
    def test_execution_emits_logs_and_spans(self, db, workflow_factory, execute_request):
        wf = workflow_factory()
        run = workflow_executor.execute(db, wf.workflow_id, execute_request("hi"))

        logs = runtime_service.logs(db, run.run_id)
        spans = runtime_service.trace(db, run.run_id)

        assert logs, "the executor should narrate the run"
        assert len(spans) == len(run.steps), "one span per executed node"
        assert all(s.duration_ms >= 0 for s in spans)

    def test_timeline_projects_every_step(self, db, workflow_factory, execute_request):
        wf = workflow_factory()
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())

        timeline = runtime_service.timeline(db, run.run_id)
        assert len(timeline) == len(run.steps)
        # Entries are laid end to end, so each starts no earlier than the last.
        starts = [t["startedAt"] for t in timeline]
        assert starts == sorted(starts)

    def test_inspection_bundles_everything(self, db, workflow_factory, execute_request):
        wf = workflow_factory()
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())

        report = runtime_service.inspect(db, run.run_id)
        assert set(report) == {"execution", "timeline", "logs", "trace", "events"}
        assert report["execution"]["executionId"] == run.run_id

    def test_progress_is_complete_for_a_finished_run(
        self, db, workflow_factory, execute_request
    ):
        wf = workflow_factory()
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())
        assert runtime_service.execution_out(run)["progress"] == 1.0


class TestTokensAndCost:
    def test_sums_tokens_and_tool_calls_from_steps(self, db, workflow_factory):
        wf = workflow_factory()
        run = WorkflowRun(
            run_id=public_id("wfr"),
            workflow_pk=wf.id,
            status="Completed",
            trigger="manual",
            input="",
            steps=[
                {"nodeId": "a", "label": "A", "kind": "agent", "status": "ok",
                 "durationMs": 5, "detail": "", "tokens": 900, "toolCalls": 3},
                {"nodeId": "b", "label": "B", "kind": "tool", "status": "ok",
                 "durationMs": 5, "detail": "", "tokens": 100, "toolCalls": 1},
            ],
        )
        db.add(run)
        db.commit()

        out = runtime_service.execution_out(run)
        assert out["tokenUsage"] == 1000
        assert out["toolInvocations"] == 4

    def test_legacy_steps_without_token_fields_do_not_crash(self, db, workflow_factory):
        """Runs recorded before token tracking existed must still render."""
        wf = workflow_factory()
        run = WorkflowRun(
            run_id=public_id("wfr"),
            workflow_pk=wf.id,
            status="Completed",
            trigger="manual",
            input="",
            steps=[{"nodeId": "a", "label": "A", "kind": "end",
                    "status": "ok", "durationMs": 1, "detail": ""}],
        )
        db.add(run)
        db.commit()

        out = runtime_service.execution_out(run)
        assert out["tokenUsage"] == 0
        assert out["toolInvocations"] == 0

    def test_cost_is_zero_on_a_local_provider(self, db):
        # The default rate is 0.0 — a local model has no per-token price, and
        # reporting a dollar figure for it would be fiction.
        assert runtime_service.cost_for(10_000) == 0.0

    def test_cost_uses_the_configured_rate(self, db, monkeypatch):
        from app.core import config

        monkeypatch.setattr(config.settings, "LLM_COST_PER_1K_TOKENS", 0.5)
        assert runtime_service.cost_for(2000) == 1.0


class TestAlerts:
    def test_failed_run_raises_an_error_alert(self, db, workflow_factory):
        wf = workflow_factory()
        db.add(
            WorkflowRun(
                run_id=public_id("wfr"), workflow_pk=wf.id, status="Failed",
                trigger="manual", input="", steps=[], error="boom",
            )
        )
        db.commit()

        raised = runtime_service.evaluate_alerts(db)
        assert any(a.severity == "Error" for a in raised)

    def test_long_running_execution_raises_a_warning(self, db, workflow_factory):
        wf = workflow_factory()
        db.add(
            WorkflowRun(
                run_id=public_id("wfr"), workflow_pk=wf.id, status="Running",
                trigger="manual", input="", steps=[],
                started_at=_now() - timedelta(minutes=LONG_RUNNING_MINUTES + 5),
            )
        )
        db.commit()

        raised = runtime_service.evaluate_alerts(db)
        assert any(a.severity == "Warning" for a in raised)

    def test_breached_approval_sla_raises_critical(self, db):
        db.add(
            Approval(
                approval_id=public_id("apr"), title="Late gate", status="Pending",
                sla_due_at=_now() - timedelta(hours=2),
            )
        )
        db.commit()

        raised = runtime_service.evaluate_alerts(db)
        assert any(a.severity == "Critical" for a in raised)

    def test_alerts_are_deduplicated_by_fingerprint(self, db, workflow_factory):
        """A condition that is still true must not re-raise on every pass."""
        wf = workflow_factory()
        db.add(
            WorkflowRun(
                run_id=public_id("wfr"), workflow_pk=wf.id, status="Failed",
                trigger="manual", input="", steps=[], error="boom",
            )
        )
        db.commit()

        first = runtime_service.evaluate_alerts(db)
        second = runtime_service.evaluate_alerts(db)

        assert len(first) == 1
        assert second == []

    def test_acknowledge_removes_it_from_the_open_list(self, db, workflow_factory):
        wf = workflow_factory()
        db.add(
            WorkflowRun(
                run_id=public_id("wfr"), workflow_pk=wf.id, status="Failed",
                trigger="manual", input="", steps=[], error="boom",
            )
        )
        db.commit()
        runtime_service.evaluate_alerts(db)

        alert = runtime_service.alerts(db)[0]
        runtime_service.acknowledge(db, alert.alert_id, "Aarav")

        assert runtime_service.alerts(db) == []
        assert len(runtime_service.alerts(db, include_acknowledged=True)) == 1

    def test_acknowledging_an_unknown_alert_is_404(self, db):
        with pytest.raises(HTTPException) as exc:
            runtime_service.acknowledge(db, "alr_missing")
        assert exc.value.status_code == 404


class TestRetry:
    def test_retry_starts_a_new_run(self, db, workflow_factory, execute_request):
        wf = workflow_factory()
        original = workflow_executor.execute(db, wf.workflow_id, execute_request("payload"))

        retried = runtime_service.retry(db, original.run_id)

        assert retried.run_id != original.run_id
        assert retried.input == "payload"

    def test_retry_rejects_an_unfinished_run(self, db, workflow_factory):
        wf = workflow_factory()
        run = WorkflowRun(
            run_id=public_id("wfr"), workflow_pk=wf.id, status="Running",
            trigger="manual", input="", steps=[],
        )
        db.add(run)
        db.commit()

        with pytest.raises(HTTPException) as exc:
            runtime_service.retry(db, run.run_id)
        assert exc.value.status_code == 409


class TestMetricsAndHealth:
    def test_metrics_reflect_recorded_runs(self, db, workflow_factory, execute_request):
        wf = workflow_factory()
        workflow_executor.execute(db, wf.workflow_id, execute_request())

        metrics = runtime_service.metrics(db)
        assert metrics["completedExecutions"] == 1
        assert metrics["successRate"] == 100.0
        assert "memoryStore" in metrics
        # Host RAM and the memory service are different things; both reported.
        assert "memory" in metrics

    def test_health_degrades_when_alerts_are_open(self, db, workflow_factory):
        assert runtime_service.health(db)["status"] == "ok"

        wf = workflow_factory()
        db.add(
            WorkflowRun(
                run_id=public_id("wfr"), workflow_pk=wf.id, status="Failed",
                trigger="manual", input="", steps=[], error="boom",
            )
        )
        db.commit()
        runtime_service.evaluate_alerts(db)

        assert runtime_service.health(db)["status"] in ("degraded", "critical")

    def test_dashboard_returns_every_panel(self, db):
        dashboard = runtime_service.dashboard(db)
        assert set(dashboard) == {
            "metrics", "activeExecutions", "activeAlerts", "recentEvents"
        }
