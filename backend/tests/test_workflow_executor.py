"""Workflow executor: graph traversal, approval gates and runtime controls."""

import pytest
from app.core.errors import HTTPException

from app.models.workflow import Approval, WorkflowRun
from app.services.workflow_executor import MAX_NODE_VISITS, workflow_executor


def _node(node_id: str, kind: str, label: str | None = None) -> dict:
    return {
        "id": node_id,
        "type": "agenticNode",
        "position": {"x": 0, "y": 0},
        "data": {"kind": kind, "label": label or node_id},
    }


def _edge(source: str, target: str) -> dict:
    return {"id": f"{source}-{target}", "source": source, "target": target}


class TestExecution:
    def test_walks_graph_to_completion(self, db, workflow_factory, execute_request):
        wf = workflow_factory()
        run = workflow_executor.execute(db, wf.workflow_id, execute_request("hello"))

        assert run.status == "Completed"
        assert [s["nodeId"] for s in run.steps] == ["n1", "n2"]
        assert run.finished_at is not None

    def test_records_outcome_on_the_workflow(self, db, workflow_factory, execute_request):
        wf = workflow_factory()
        workflow_executor.execute(db, wf.workflow_id, execute_request())

        db.refresh(wf)
        assert wf.executions == 1
        assert wf.success_rate == 100

    def test_rejects_empty_graph(self, db, workflow_factory, execute_request):
        wf = workflow_factory(nodes=[], edges=[])
        with pytest.raises(HTTPException) as exc:
            workflow_executor.execute(db, wf.workflow_id, execute_request())
        assert exc.value.status_code == 409

    def test_rejects_disabled_workflow(self, db, workflow_factory, execute_request):
        wf = workflow_factory(is_enabled=False)
        with pytest.raises(HTTPException) as exc:
            workflow_executor.execute(db, wf.workflow_id, execute_request())
        assert exc.value.status_code == 409

    def test_unknown_workflow_is_404(self, db, execute_request):
        with pytest.raises(HTTPException) as exc:
            workflow_executor.execute(db, "wf_missing", execute_request())
        assert exc.value.status_code == 404

    def test_cycle_is_stopped_by_the_visit_limit(self, db, workflow_factory, execute_request):
        """A graph drawn as a loop must terminate rather than hang."""
        wf = workflow_factory(
            nodes=[_node("n1", "trigger"), _node("n2", "notification")],
            # n2 -> n1 closes the loop.
            edges=[_edge("n1", "n2"), _edge("n2", "n1")],
        )
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())

        # `seen` prevents re-visiting, so this completes rather than looping —
        # the point is that it terminates and stays under the guard.
        assert run.status in ("Completed", "Failed")
        assert len(run.steps) <= MAX_NODE_VISITS

    def test_skipped_step_does_not_fail_the_run(self, db, workflow_factory, execute_request):
        """A notification with no delivery channel is skipped, not fatal."""
        wf = workflow_factory(
            nodes=[_node("n1", "trigger"), _node("n2", "notification"), _node("n3", "end")],
            edges=[_edge("n1", "n2"), _edge("n2", "n3")],
        )
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())

        statuses = {s["nodeId"]: s["status"] for s in run.steps}
        assert statuses["n2"] == "skipped"
        assert statuses["n3"] == "ok"
        assert run.status == "Completed"

    def test_unbound_agent_node_fails_the_run(self, db, workflow_factory, execute_request):
        wf = workflow_factory(
            nodes=[_node("n1", "trigger"), _node("n2", "agent")],
            edges=[_edge("n1", "n2")],
        )
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())

        assert run.status == "Failed"
        assert "No agent bound" in (run.error or "")


class TestApprovalGate:
    def test_parks_the_run_and_raises_an_approval(self, db, workflow_factory, execute_request):
        wf = workflow_factory(
            nodes=[_node("n1", "trigger"), _node("n2", "approval"), _node("n3", "end")],
            edges=[_edge("n1", "n2"), _edge("n2", "n3")],
        )
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())

        assert run.status == "AwaitingApproval"
        assert run.current_node == "n2"

        gate = db.query(Approval).filter(Approval.run_id == run.run_id).one()
        assert gate.status == "Pending"

    def test_resume_approved_continues_past_the_gate(
        self, db, workflow_factory, execute_request
    ):
        wf = workflow_factory(
            nodes=[_node("n1", "trigger"), _node("n2", "approval"), _node("n3", "end")],
            edges=[_edge("n1", "n2"), _edge("n2", "n3")],
        )
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())
        workflow_executor.resume(db, run, approved=True, note="looks fine")

        db.refresh(run)
        assert run.status == "Completed"
        assert any(s["nodeId"] == "n3" for s in run.steps)

    def test_resume_rejected_cancels_the_run(self, db, workflow_factory, execute_request):
        wf = workflow_factory(
            nodes=[_node("n1", "trigger"), _node("n2", "approval"), _node("n3", "end")],
            edges=[_edge("n1", "n2"), _edge("n2", "n3")],
        )
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())
        workflow_executor.resume(db, run, approved=False, note="not allowed")

        db.refresh(run)
        assert run.status == "Cancelled"
        # The downstream node must never have run.
        assert not any(s["nodeId"] == "n3" for s in run.steps)


class TestRuntimeControls:
    def _parked_run(self, db, workflow_factory, execute_request):
        wf = workflow_factory(
            nodes=[_node("n1", "trigger"), _node("n2", "approval"), _node("n3", "end")],
            edges=[_edge("n1", "n2"), _edge("n2", "n3")],
        )
        return workflow_executor.execute(db, wf.workflow_id, execute_request())

    def test_pause_then_resume(self, db, workflow_factory, execute_request):
        run = self._parked_run(db, workflow_factory, execute_request)

        paused = workflow_executor.pause(db, run.run_id, "holding")
        assert paused.status == "Paused"

        resumed = workflow_executor.resume_paused(db, run.run_id)
        assert resumed.status in ("Completed", "Running", "AwaitingApproval")
        # The synthetic marker step must not linger in the timeline.
        assert all(s.get("kind") != "control" for s in resumed.steps)

    def test_cancel_withdraws_the_open_gate(self, db, workflow_factory, execute_request):
        run = self._parked_run(db, workflow_factory, execute_request)
        cancelled = workflow_executor.cancel(db, run.run_id, "no longer needed")

        assert cancelled.status == "Cancelled"
        gate = db.query(Approval).filter(Approval.run_id == run.run_id).one()
        assert gate.status == "Rejected"

    def test_cannot_control_a_finished_run(self, db, workflow_factory, execute_request):
        wf = workflow_factory()
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())

        with pytest.raises(HTTPException) as exc:
            workflow_executor.pause(db, run.run_id)
        assert exc.value.status_code == 409

    def test_resume_requires_a_paused_run(self, db, workflow_factory, execute_request):
        wf = workflow_factory()
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())

        with pytest.raises(HTTPException) as exc:
            workflow_executor.resume_paused(db, run.run_id)
        assert exc.value.status_code == 409


class TestStatistics:
    def test_counts_and_success_rate(self, db, workflow_factory, execute_request):
        wf = workflow_factory()
        workflow_executor.execute(db, wf.workflow_id, execute_request())

        stats = workflow_executor.statistics(db)
        assert stats["totalRuns"] == 1
        assert stats["completed"] == 1
        assert stats["successRate"] == 100.0

    def test_health_reports_engines(self, db):
        health = workflow_executor.health(db)
        assert health["status"] == "ok"
        assert "native" in health["engines"]

    def test_runs_are_scoped_to_their_workflow(self, db, workflow_factory, execute_request):
        first = workflow_factory("First")
        second = workflow_factory("Second")
        workflow_executor.execute(db, first.workflow_id, execute_request())
        workflow_executor.execute(db, second.workflow_id, execute_request())

        assert len(workflow_executor.runs(db)) == 2
        assert len(workflow_executor.runs(db, first.workflow_id)) == 1
