"""Approval engine and human-in-the-loop queue.

A decision on an approval that came from a workflow resumes the parked run â€”
that link is what makes the gate real rather than a status field.
"""

from datetime import UTC, datetime, timedelta

from app.core.errors import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.user import User
from app.models.workflow import Approval, WorkflowRun
from app.services.event_bus import event_bus
from app.services.workflow_executor import workflow_executor

TERMINAL = {"Approved", "Rejected"}


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class ApprovalEngine:
    # --------------------------------------------------------------- Queries
    def list_approvals(
        self, db: Session, status_filter: str | None = None, limit: int = 200
    ) -> list[Approval]:
        stmt = select(Approval).order_by(Approval.created_at.desc()).limit(limit)
        if status_filter and status_filter != "All":
            stmt = stmt.where(Approval.status == status_filter)
        return list(db.scalars(stmt))

    def counts(self, db: Session) -> dict[str, int]:
        rows = db.execute(
            select(Approval.status, func.count()).group_by(Approval.status)
        ).all()
        counts = {"Pending": 0, "Approved": 0, "Rejected": 0, "Escalated": 0}
        for name, total in rows:
            counts[name] = total
        counts["All"] = sum(v for k, v in counts.items() if k != "All")
        return counts

    def get(self, db: Session, approval_id: str) -> Approval:
        approval = db.scalar(select(Approval).where(Approval.approval_id == approval_id))
        if not approval:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Approval '{approval_id}' was not found",
            )
        return approval

    def create(self, db: Session, data, requester: str) -> Approval:
        approval = Approval(
            approval_id=public_id("apr"),
            title=data.title,
            description=data.description,
            category=data.category,
            priority=data.priority,
            payload=data.payload,
            requester=requester,
            risk_score=45,
            sla_due_at=_now() + timedelta(hours=8),
        )
        db.add(approval)
        db.commit()
        db.refresh(approval)
        event_bus.publish(
            f"Approval raised: {approval.title}",
            channel="approval",
            level="warning",
            source=requester,
            meta={"approvalId": approval.approval_id},
        )
        return approval

    # -------------------------------------------------------------- Decisions
    def _guard(self, approval: Approval) -> None:
        if approval.status in TERMINAL:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"This request was already {approval.status.lower()} "
                f"by {approval.decided_by or 'another reviewer'}.",
            )

    def _resume_run(self, db: Session, approval: Approval, *, approved: bool, note: str) -> None:
        if not approval.run_id:
            return
        run = db.scalar(select(WorkflowRun).where(WorkflowRun.run_id == approval.run_id))
        if run and run.status == "AwaitingApproval":
            workflow_executor.resume(db, run, approved=approved, note=note)

    def decide(
        self, db: Session, approval_id: str, *, approved: bool, note: str, user: User
    ) -> Approval:
        approval = self.get(db, approval_id)
        self._guard(approval)

        approval.status = "Approved" if approved else "Rejected"
        approval.decided_by = user.full_name
        approval.decided_at = _now()
        approval.decision_note = note or None
        db.commit()

        event_bus.publish(
            f"{approval.title} {'approved' if approved else 'rejected'} by {user.full_name}",
            channel="approval",
            level="success" if approved else "error",
            source=user.full_name,
            meta={"approvalId": approval.approval_id},
        )

        self._resume_run(db, approval, approved=approved, note=note)
        db.refresh(approval)
        return approval

    def escalate(self, db: Session, approval_id: str, note: str, user: User) -> Approval:
        approval = self.get(db, approval_id)
        self._guard(approval)

        approval.status = "Escalated"
        approval.priority = "Critical"
        approval.decision_note = note or None
        # Escalation moves the request up a level; it stays open, so the SLA
        # clock is shortened rather than cleared.
        approval.sla_due_at = _now() + timedelta(hours=1)
        db.commit()

        event_bus.publish(
            f"{approval.title} escalated by {user.full_name}",
            channel="approval",
            level="warning",
            source=user.full_name,
            meta={"approvalId": approval.approval_id},
        )
        db.refresh(approval)
        return approval

    # ------------------------------------------------------------------ HITL
    def queue(self, db: Session, limit: int = 50) -> list[Approval]:
        """Open items, most urgent first: Critical â†’ High â†’ Medium â†’ Low, then age."""
        order = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}
        open_items = list(
            db.scalars(
                select(Approval)
                .where(Approval.status.in_(["Pending", "Escalated"]))
                .limit(limit)
            )
        )
        return sorted(
            open_items,
            key=lambda a: (order.get(a.priority, 9), a.created_at),
        )


approval_engine = ApprovalEngine()
