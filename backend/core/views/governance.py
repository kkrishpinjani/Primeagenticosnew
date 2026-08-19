"""AI Governance, Risk & Compliance (GRC) Center endpoints (Sprint 12).

Everything lives under `/api/v1/governance/*`, matching the paths
`frontend/services/governance.ts` calls. Same read/write split as every prior
sprint: any signed-in user can read; only an administrator can create,
change, approve, reject or generate.
"""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response
from sqlalchemy import func, select

from app.models.governance import ComplianceControl, GovernancePolicy, ModelApproval, Risk
from app.models.llmops import AIModel
from app.schemas.governance import (
    GovernancePolicyRequest,
    GovernanceReportRequest,
    ModelApprovalRejectRequest,
    RiskRequest,
)
from app.services.approval_service import approval_service
from app.services.audit_repository_service import audit_repository_service
from app.services.compliance_service import compliance_service
from app.services.governance_report_service import governance_report_service
from app.services.inventory_service import inventory_service
from app.services.model_card_service import model_card_service
from app.services.policy_service import policy_service
from app.services.risk_service import risk_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class GovernanceView(ServiceView):
    """Read access for any signed-in user; the write routes add `IsAdmin`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"


class AdminGovernanceView(GovernanceView):
    permission_classes = [IsAdmin]


def _model_names(db) -> dict[str, tuple[str, str]]:
    return {m.model_id: (m.name, m.provider) for m in db.scalars(select(AIModel))}


def policy_out(policy: GovernancePolicy) -> dict:
    return {
        "policyId": policy.policy_id,
        "name": policy.name,
        "description": policy.description,
        "category": policy.category,
        "version": policy.version,
        "owner": policy.owner,
        "status": policy.status,
        "effectiveDate": policy.effective_date,
        "reviewDate": policy.review_date,
        "createdAt": policy.created_at,
    }


def risk_out(risk: Risk) -> dict:
    return {
        "riskId": risk.risk_id,
        "title": risk.title,
        "description": risk.description,
        "category": risk.category,
        "severity": risk.severity,
        "likelihood": risk.likelihood,
        "owner": risk.owner,
        "mitigationPlan": risk.mitigation_plan,
        "status": risk.status,
        "reviewDate": risk.review_date,
    }


def framework_out(framework) -> dict:
    return {
        "frameworkId": framework.framework_id,
        "name": framework.name,
        "version": framework.version,
        "description": framework.description,
    }


def control_out(control: ComplianceControl) -> dict:
    return {
        "controlId": control.control_id,
        "frameworkId": control.framework_id,
        "code": control.code,
        "title": control.title,
        "status": control.status,
        "owner": control.owner,
        "evidenceCount": control.evidence_count,
    }


def approval_out(approval: ModelApproval, names: dict[str, tuple[str, str]]) -> dict:
    name, provider = names.get(approval.model_id, (approval.model_id, ""))
    return {
        "approvalId": approval.approval_id,
        "modelId": approval.model_id,
        "requestedBy": approval.requested_by,
        "reviewer": approval.reviewer,
        "status": approval.status,
        "requestedAt": approval.requested_at,
        "completedAt": approval.completed_at,
        "comments": approval.comments,
        "modelName": name,
        "modelProvider": provider,
    }


def report_out(report) -> dict:
    return {
        "reportId": report.report_id,
        "title": report.title,
        "reportType": report.report_type,
        "generatedAt": report.generated_at,
        "generatedBy": report.generated_by,
        "summary": report.summary,
    }


# ==================================================================== Dashboard
class GovernanceDashboardView(GovernanceView):
    def get(self, request):
        db = self.db
        compliance_service.ensure_seeded(db)

        active_policies = db.scalar(
            select(func.count(GovernancePolicy.id)).where(GovernancePolicy.status == "Published")
        ) or 0
        open_risks = db.scalar(select(func.count(Risk.id)).where(Risk.status == "Open")) or 0
        pending_approvals = db.scalar(
            select(func.count(ModelApproval.id)).where(ModelApproval.status == "Pending")
        ) or 0
        controls = list(db.scalars(select(ComplianceControl)))
        compliant = sum(1 for c in controls if c.status == "Compliant")
        compliance_score = round((compliant / len(controls)) * 100) if controls else 0

        return Response(
            {
                "activePolicies": active_policies,
                "openRisks": open_risks,
                "pendingApprovals": pending_approvals,
                "complianceScore": compliance_score,
                "auditEvidence": len(audit_repository_service.evidence(db)),
                "governedAssets": len(inventory_service.assets(db)),
            }
        )


# ======================================================================= Policy
class PolicyListView(GovernanceView):
    def get(self, request):
        return Response({"policies": [policy_out(p) for p in policy_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        policy = policy_service.create(self.db, parse(GovernancePolicyRequest, request), self.actor)
        return Response(policy_out(policy), status=status.HTTP_201_CREATED)


class PolicyDetailView(AdminGovernanceView):
    def get(self, request, policy_id):
        return Response(policy_out(policy_service.get(self.db, policy_id)))

    def put(self, request, policy_id):
        policy = policy_service.update(self.db, policy_id, parse(GovernancePolicyRequest, request))
        return Response(policy_out(policy))

    patch = put

    def delete(self, request, policy_id):
        policy_service.delete(self.db, policy_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ========================================================================= Risk
class RiskListView(GovernanceView):
    def get(self, request):
        return Response({"risks": [risk_out(r) for r in risk_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        risk = risk_service.create(self.db, parse(RiskRequest, request), self.actor)
        return Response(risk_out(risk), status=status.HTTP_201_CREATED)


class RiskDetailView(AdminGovernanceView):
    def put(self, request, risk_id):
        risk = risk_service.update(self.db, risk_id, parse(RiskRequest, request))
        return Response(risk_out(risk))

    patch = put

    def delete(self, request, risk_id):
        risk_service.delete(self.db, risk_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ================================================================== Compliance
class ComplianceView(GovernanceView):
    def get(self, request):
        db = self.db
        compliance_service.ensure_seeded(db)
        return Response(
            {
                "frameworks": [framework_out(f) for f in compliance_service.frameworks(db)],
                "controls": [control_out(c) for c in compliance_service.controls(db)],
            }
        )


# =================================================================== Approvals
class ApprovalListView(GovernanceView):
    def get(self, request):
        names = _model_names(self.db)
        return Response(
            {"approvals": [approval_out(a, names) for a in approval_service.list(self.db)]}
        )


class ApprovalApproveView(AdminGovernanceView):
    def post(self, request, approval_id):
        approval = approval_service.approve(self.db, approval_id, self.actor)
        names = _model_names(self.db)
        return Response(approval_out(approval, names))


class ApprovalRejectView(AdminGovernanceView):
    def post(self, request, approval_id):
        payload = parse(ModelApprovalRejectRequest, request)
        approval = approval_service.reject(self.db, approval_id, self.actor, payload.comments)
        names = _model_names(self.db)
        return Response(approval_out(approval, names))


# ===================================================================== Evidence
class AuditEvidenceListView(GovernanceView):
    def get(self, request):
        return Response({"evidence": audit_repository_service.evidence(self.db)})


# ======================================================================= Assets
class AssetListView(GovernanceView):
    def get(self, request):
        return Response({"assets": inventory_service.assets(self.db)})


# =================================================================== Model Cards
class ModelCardListView(GovernanceView):
    def get(self, request):
        return Response({"modelCards": model_card_service.cards(self.db)})


# ======================================================================= Reports
class GovernanceReportListView(GovernanceView):
    def get(self, request):
        return Response({"reports": [report_out(r) for r in governance_report_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        payload = parse(GovernanceReportRequest, request)
        report = governance_report_service.generate(self.db, payload.reportType, self.actor)
        return Response(report_out(report), status=status.HTTP_201_CREATED)


class GovernanceReportDetailView(GovernanceView):
    def get(self, request, report_id):
        return Response(report_out(governance_report_service.get(self.db, report_id)))


def _forbidden() -> Response:
    return Response(
        {"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN
    )
