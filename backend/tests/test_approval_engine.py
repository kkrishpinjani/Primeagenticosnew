"""Approval engine: decisions, escalation and workflow resumption."""

import pytest
from app.core.errors import HTTPException

from app.models.agent import public_id
from app.models.workflow import Approval
from app.services.approval_engine import approval_engine


class _User:
    """Minimal stand-in for the authenticated user the engine records."""

    full_name = "Aarav Sharma"
    email = "aarav@example.com"


@pytest.fixture()
def user():
    return _User()


@pytest.fixture()
def pending(db):
    def _make(**kwargs):
        approval = Approval(
            approval_id=public_id("apr"),
            title=kwargs.pop("title", "Release budget"),
            description=kwargs.pop("description", "Approve spend"),
            status="Pending",
            priority=kwargs.pop("priority", "Medium"),
            **kwargs,
        )
        db.add(approval)
        db.commit()
        db.refresh(approval)
        return approval

    return _make


class TestDecisions:
    def test_approve_records_who_and_when(self, db, pending, user):
        approval = pending()
        decided = approval_engine.decide(
            db, approval.approval_id, approved=True, note="fine", user=user
        )

        assert decided.status == "Approved"
        assert decided.decided_by == user.full_name
        assert decided.decision_note == "fine"
        assert decided.decided_at is not None

    def test_reject_records_the_outcome(self, db, pending, user):
        approval = pending()
        decided = approval_engine.decide(
            db, approval.approval_id, approved=False, note="over budget", user=user
        )

        assert decided.status == "Rejected"
        assert decided.decision_note == "over budget"

    def test_unknown_approval_is_404(self, db, user):
        with pytest.raises(HTTPException) as exc:
            approval_engine.decide(db, "apr_missing", approved=True, note="", user=user)
        assert exc.value.status_code == 404


class TestEscalation:
    def test_escalation_keeps_the_request_open(self, db, pending, user):
        approval = pending(priority="Low")
        escalated = approval_engine.escalate(db, approval.approval_id, "needs a director", user)

        # Still actionable — escalation raises urgency, it does not decide.
        assert escalated.status == "Escalated"
        assert escalated.priority == "Critical"


class TestQueries:
    def test_counts_group_by_status(self, db, pending, user):
        pending(title="One")
        second = pending(title="Two")
        approval_engine.decide(db, second.approval_id, approved=True, note="", user=user)

        counts = approval_engine.counts(db)
        assert counts["Pending"] == 1
        assert counts["Approved"] == 1
        assert counts["All"] == 2

    def test_list_filters_by_status(self, db, pending, user):
        pending(title="Open")
        done = pending(title="Closed")
        approval_engine.decide(db, done.approval_id, approved=True, note="", user=user)

        assert len(approval_engine.list_approvals(db, "Pending")) == 1
        assert len(approval_engine.list_approvals(db, None)) == 2

    def test_queue_surfaces_actionable_requests(self, db, pending):
        pending(title="Critical", priority="Critical")
        pending(title="Low", priority="Low")

        queue = approval_engine.queue(db)
        assert len(queue) == 2
        # Most urgent first — the queue exists to be worked top-down.
        assert queue[0].priority == "Critical"


class TestWorkflowGate:
    def test_approving_a_gate_resumes_its_run(
        self, db, workflow_factory, execute_request, user
    ):
        """The decision must actually unblock the parked workflow."""
        from app.services.workflow_executor import workflow_executor

        wf = workflow_factory(
            nodes=[
                {"id": "n1", "type": "agenticNode", "position": {"x": 0, "y": 0},
                 "data": {"kind": "trigger", "label": "Start"}},
                {"id": "n2", "type": "agenticNode", "position": {"x": 1, "y": 0},
                 "data": {"kind": "approval", "label": "Gate"}},
                {"id": "n3", "type": "agenticNode", "position": {"x": 2, "y": 0},
                 "data": {"kind": "end", "label": "Done"}},
            ],
            edges=[
                {"id": "e1", "source": "n1", "target": "n2"},
                {"id": "e2", "source": "n2", "target": "n3"},
            ],
        )
        run = workflow_executor.execute(db, wf.workflow_id, execute_request())
        assert run.status == "AwaitingApproval"

        gate = db.query(Approval).filter(Approval.run_id == run.run_id).one()
        approval_engine.decide(db, gate.approval_id, approved=True, note="go", user=user)

        db.refresh(run)
        assert run.status == "Completed"
