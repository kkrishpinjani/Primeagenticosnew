"""Model approval workflow — the governance gate before production deployment
(Sprint 12). `model_id` always references a real `llmops.AIModel` row."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.governance import ModelApproval
from app.services.event_bus import event_bus


class ApprovalService:
    def list(self, db: Session) -> list[ModelApproval]:
        return list(db.scalars(select(ModelApproval).order_by(ModelApproval.requested_at.desc())))

    def get(self, db: Session, approval_id: str) -> ModelApproval:
        row = db.scalar(select(ModelApproval).where(ModelApproval.approval_id == approval_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Approval request '{approval_id}' was not found",
            )
        return row

    def request_approval(
        self, db: Session, model_id: str, requested_by: str = "system"
    ) -> ModelApproval:
        """Open a Pending approval for a real model. Used by the LLMOps seed
        bootstrap; not yet exposed as its own endpoint (no component in this
        sprint requests one manually — see the module's own planned
        enhancements list)."""
        approval = ModelApproval(
            approval_id=public_id("approval"),
            model_id=model_id,
            requested_by=requested_by,
            status="Pending",
        )
        db.add(approval)
        db.commit()
        db.refresh(approval)
        return approval

    def approve(self, db: Session, approval_id: str, reviewer: str) -> ModelApproval:
        approval = self.get(db, approval_id)
        if approval.status != "Pending":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Approval '{approval_id}' is already {approval.status.lower()}.",
            )
        approval.status = "Approved"
        approval.reviewer = reviewer
        approval.completed_at = datetime.now(UTC)
        db.commit()
        db.refresh(approval)
        event_bus.publish(
            f"Model approval '{approval.approval_id}' approved by {reviewer}",
            channel="platform",
            source="governance",
        )
        return approval

    def reject(self, db: Session, approval_id: str, reviewer: str, comments: str) -> ModelApproval:
        approval = self.get(db, approval_id)
        if approval.status != "Pending":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Approval '{approval_id}' is already {approval.status.lower()}.",
            )
        approval.status = "Rejected"
        approval.reviewer = reviewer
        approval.comments = comments
        approval.completed_at = datetime.now(UTC)
        db.commit()
        db.refresh(approval)
        event_bus.publish(
            f"Model approval '{approval.approval_id}' rejected by {reviewer}",
            channel="platform",
            source="governance",
            level="warning",
        )
        return approval


approval_service = ApprovalService()
