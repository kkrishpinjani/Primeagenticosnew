"""Approval dashboard and human-review queue endpoints."""

from fastapi import APIRouter, Query, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.workflow import (
    ApprovalCreate,
    ApprovalDecision,
    ApprovalListResponse,
    ApprovalOut,
)
from app.services.approval_engine import approval_engine

router = APIRouter(prefix="/approvals", tags=["Approvals"])


@router.get("", response_model=ApprovalListResponse, summary="List approvals")
def list_approvals(
    db: DbSession,
    user: CurrentUser,
    status_filter: str | None = Query(default=None, alias="status"),
) -> ApprovalListResponse:
    items = approval_engine.list_approvals(db, status_filter)
    return ApprovalListResponse(
        approvals=[ApprovalOut.model_validate(a) for a in items],
        counts=approval_engine.counts(db),
    )


@router.get("/queue", response_model=ApprovalListResponse,
            summary="Human review queue, most urgent first")
def review_queue(db: DbSession, user: CurrentUser) -> ApprovalListResponse:
    return ApprovalListResponse(
        approvals=[ApprovalOut.model_validate(a) for a in approval_engine.queue(db)],
        counts=approval_engine.counts(db),
    )


@router.post("", response_model=ApprovalOut, status_code=status.HTTP_201_CREATED,
             summary="Raise an approval manually")
def create_approval(
    payload: ApprovalCreate, db: DbSession, user: CurrentUser
) -> ApprovalOut:
    return ApprovalOut.model_validate(
        approval_engine.create(db, payload, requester=user.full_name)
    )


@router.get("/{approval_id}", response_model=ApprovalOut, summary="Get one approval")
def get_approval(approval_id: str, db: DbSession, user: CurrentUser) -> ApprovalOut:
    return ApprovalOut.model_validate(approval_engine.get(db, approval_id))


@router.post("/{approval_id}/approve", response_model=ApprovalOut, summary="Approve")
def approve(
    approval_id: str, payload: ApprovalDecision, db: DbSession, user: CurrentUser
) -> ApprovalOut:
    return ApprovalOut.model_validate(
        approval_engine.decide(db, approval_id, approved=True, note=payload.note, user=user)
    )


@router.post("/{approval_id}/reject", response_model=ApprovalOut, summary="Reject")
def reject(
    approval_id: str, payload: ApprovalDecision, db: DbSession, user: CurrentUser
) -> ApprovalOut:
    return ApprovalOut.model_validate(
        approval_engine.decide(db, approval_id, approved=False, note=payload.note, user=user)
    )


@router.post("/{approval_id}/escalate", response_model=ApprovalOut, summary="Escalate")
def escalate(
    approval_id: str, payload: ApprovalDecision, db: DbSession, user: CurrentUser
) -> ApprovalOut:
    return ApprovalOut.model_validate(
        approval_engine.escalate(db, approval_id, payload.note, user)
    )
