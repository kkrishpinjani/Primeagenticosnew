"""Celery dispatch.

The important property is not that Celery works — it is that the platform keeps
working when Celery does not. These tests cover the three states: no queue
configured, queue configured and reachable, and queue configured but broken.
"""

import pytest

from app.worker import celery_app, dispatch_workflow, queue_available


class TestConfiguration:
    def test_queue_is_off_by_default(self):
        """A default install must not require Redis."""
        assert queue_available() is False

    def test_tasks_are_registered(self):
        registered = set(celery_app.tasks)
        assert "workflows.execute" in registered
        assert "runtime.evaluate_alerts" in registered
        assert "knowledge.reembed_pending" in registered

    def test_late_acknowledgement_is_enabled(self):
        """A worker that dies must return the run to the queue, not drop it."""
        assert celery_app.conf.task_acks_late is True
        assert celery_app.conf.task_reject_on_worker_lost is True

    def test_prefetch_is_one(self):
        # A long inference must not leave later tasks stranded behind it.
        assert celery_app.conf.worker_prefetch_multiplier == 1

    def test_beat_schedule_covers_alerts_and_reembedding(self):
        schedule = celery_app.conf.beat_schedule
        assert "evaluate-alerts" in schedule
        assert "reembed-pending" in schedule


class TestDispatch:
    def test_runs_inline_when_no_queue_is_configured(
        self, db, workflow_factory, execute_request
    ):
        wf = workflow_factory()
        result = dispatch_workflow(db, wf.workflow_id, execute_request("hello"))

        assert result["queued"] is False
        assert result["run"]["status"] == "Completed"

    def test_queues_when_the_broker_accepts(
        self, db, workflow_factory, execute_request, monkeypatch
    ):
        from app.core import config
        from app import worker

        monkeypatch.setattr(config.settings, "CELERY_ENABLED", True)

        class _Task:
            id = "task-123"

        monkeypatch.setattr(
            worker.execute_workflow_task, "delay", lambda *a, **k: _Task()
        )

        wf = workflow_factory()
        result = dispatch_workflow(db, wf.workflow_id, execute_request())

        assert result["queued"] is True
        assert result["taskId"] == "task-123"

    def test_falls_back_inline_when_the_broker_is_unreachable(
        self, db, workflow_factory, execute_request, monkeypatch
    ):
        """A dead broker must not silently swallow the run."""
        from app.core import config
        from app import worker

        monkeypatch.setattr(config.settings, "CELERY_ENABLED", True)

        def _boom(*args, **kwargs):
            raise ConnectionError("broker unreachable")

        monkeypatch.setattr(worker.execute_workflow_task, "delay", _boom)

        wf = workflow_factory()
        result = dispatch_workflow(db, wf.workflow_id, execute_request())

        assert result["queued"] is False
        assert result["run"]["status"] == "Completed"
        # The operator is told the queue failed rather than left guessing.
        assert "queueError" in result

    def test_unknown_workflow_still_raises_inline(self, db, execute_request):
        from app.core.errors import HTTPException

        with pytest.raises(HTTPException) as exc:
            dispatch_workflow(db, "wf_missing", execute_request())
        assert exc.value.status_code == 404
