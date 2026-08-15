"""Approval queue endpoints. Ported from `app/api/v1/approvals.py`."""

from rest_framework import status
from rest_framework.response import Response

from app.schemas.workflow import ApprovalCreate, ApprovalDecision, ApprovalOut
from app.services.approval_engine import approval_engine
from core.api import dump, dump_many, parse
from core.db import ServiceView


class ApprovalListView(ServiceView):
    def get(self, request):
        # `status` is a query filter, not a path segment — the UI's tab strip
        # sends it on every switch.
        items = approval_engine.list_approvals(self.db, request.query_params.get("status"))
        return Response(
            {
                "approvals": dump_many(ApprovalOut, items),
                "counts": approval_engine.counts(self.db),
            }
        )

    def post(self, request):
        approval = approval_engine.create(
            self.db, parse(ApprovalCreate, request), requester=request.user.full_name
        )
        return Response(dump(ApprovalOut, approval), status=status.HTTP_201_CREATED)


class ApprovalQueueView(ServiceView):
    def get(self, request):
        return Response(
            {
                "approvals": dump_many(ApprovalOut, approval_engine.queue(self.db)),
                "counts": approval_engine.counts(self.db),
            }
        )


class ApprovalDetailView(ServiceView):
    def get(self, request, approval_id):
        return Response(dump(ApprovalOut, approval_engine.get(self.db, approval_id)))


class ApprovalApproveView(ServiceView):
    def post(self, request, approval_id):
        payload = parse(ApprovalDecision, request)
        approval = approval_engine.decide(
            self.db, approval_id, approved=True, note=payload.note, user=request.user
        )
        return Response(dump(ApprovalOut, approval))


class ApprovalRejectView(ServiceView):
    def post(self, request, approval_id):
        payload = parse(ApprovalDecision, request)
        approval = approval_engine.decide(
            self.db, approval_id, approved=False, note=payload.note, user=request.user
        )
        return Response(dump(ApprovalOut, approval))


class ApprovalEscalateView(ServiceView):
    def post(self, request, approval_id):
        payload = parse(ApprovalDecision, request)
        approval = approval_engine.escalate(self.db, approval_id, payload.note, request.user)
        return Response(dump(ApprovalOut, approval))
