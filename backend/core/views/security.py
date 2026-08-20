"""AI Security Operations (AISecOps) endpoints (Sprint 14).

Everything lives under `/api/v1/security/*`, matching the paths
`frontend/services/security.ts` calls. Same read/write split as every prior
sprint: any signed-in user can read; only an administrator can create,
change, delete, acknowledge, or generate.
"""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response

from app.models.security import SecurityIncident, SecurityPolicy
from app.schemas.security import (
    PromptScanRequest,
    SecurityIncidentRequest,
    SecurityPolicyRequest,
    SecurityReportRequest,
)
from app.services.incident_service import incident_service
from app.services.prompt_security_service import prompt_security_service
from app.services.runtime_security_service import runtime_security_service
from app.services.security_dashboard_service import security_dashboard_service
from app.services.security_policy_service import security_policy_service
from app.services.security_report_service import security_report_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class SecurityView(ServiceView):
    """Read access for any signed-in user; the write routes add `IsAdmin`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"


class AdminSecurityView(SecurityView):
    permission_classes = [IsAdmin]


def policy_out(policy: SecurityPolicy) -> dict:
    return {
        "policyId": policy.policy_id,
        "name": policy.name,
        "description": policy.description,
        "category": policy.category,
        "enforcementMode": policy.enforcement_mode,
        "version": policy.version,
        "owner": policy.owner,
        "status": policy.status,
        "exceptions": policy.exceptions or [],
        "complianceMapping": policy.compliance_mapping or [],
        "effectiveDate": policy.effective_date,
        "reviewDate": policy.review_date,
        "createdAt": policy.created_at,
    }


def incident_out(incident: SecurityIncident) -> dict:
    return {
        "incidentId": incident.incident_id,
        "title": incident.title,
        "description": incident.description,
        "severity": incident.severity,
        "category": incident.category,
        "owner": incident.owner,
        "source": incident.source,
        "sourceRef": incident.source_ref,
        "status": incident.status,
        "investigationNotes": incident.investigation_notes,
        "remediationPlan": incident.remediation_plan,
        "lessonsLearned": incident.lessons_learned,
        "detectedAt": incident.detected_at,
        "resolvedAt": incident.resolved_at,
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
class SecurityDashboardView(SecurityView):
    def get(self, request):
        return Response(security_dashboard_service.dashboard(self.db))


# ================================================================ Prompt Security
class PromptFindingsView(SecurityView):
    def get(self, request):
        return Response(
            {
                "findings": prompt_security_service.prompt_findings(self.db),
                "risk": prompt_security_service.risk_score(self.db),
            }
        )


class PiiFindingsView(SecurityView):
    def get(self, request):
        return Response({"findings": prompt_security_service.pii_findings(self.db)})


class ModelApiSecurityView(SecurityView):
    def get(self, request):
        return Response(prompt_security_service.model_api_security(self.db))


class PromptScanView(SecurityView):
    def post(self, request):
        payload = parse(PromptScanRequest, request)
        if not payload.prompt.strip():
            return Response(
                {"detail": "A prompt is required to scan."}, status=status.HTTP_422_UNPROCESSABLE_ENTITY
            )
        return Response(prompt_security_service.scan_prompt(payload.prompt))


class GuardrailViolationsView(SecurityView):
    def get(self, request):
        return Response({"violations": prompt_security_service.violations(self.db)})


class GuardrailViolationResolveView(AdminSecurityView):
    def post(self, request, violation_id):
        return Response(prompt_security_service.resolve_violation(self.db, violation_id, self.actor))


# ================================================================= Runtime Threat
class RuntimeAlertsView(SecurityView):
    def get(self, request):
        include = request.query_params.get("includeAcknowledged", "true").lower() in {
            "1", "true", "yes",
        }
        return Response({"alerts": runtime_security_service.alerts(self.db, include_acknowledged=include)})


class RuntimeAlertAcknowledgeView(AdminSecurityView):
    def post(self, request, alert_id):
        return Response(runtime_security_service.acknowledge(self.db, alert_id, self.actor))


class IntegrationSecurityView(SecurityView):
    def get(self, request):
        return Response(runtime_security_service.integrations(self.db))


# ======================================================================= Policy
class SecurityPolicyListView(SecurityView):
    def get(self, request):
        return Response({"policies": [policy_out(p) for p in security_policy_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        policy = security_policy_service.create(self.db, parse(SecurityPolicyRequest, request), self.actor)
        return Response(policy_out(policy), status=status.HTTP_201_CREATED)


class SecurityPolicyDetailView(AdminSecurityView):
    def get(self, request, policy_id):
        return Response(policy_out(security_policy_service.get(self.db, policy_id)))

    def put(self, request, policy_id):
        policy = security_policy_service.update(self.db, policy_id, parse(SecurityPolicyRequest, request))
        return Response(policy_out(policy))

    patch = put

    def delete(self, request, policy_id):
        security_policy_service.delete(self.db, policy_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ===================================================================== Incidents
class SecurityIncidentListView(SecurityView):
    def get(self, request):
        return Response({"incidents": [incident_out(i) for i in incident_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        incident = incident_service.create(self.db, parse(SecurityIncidentRequest, request), self.actor)
        return Response(incident_out(incident), status=status.HTTP_201_CREATED)


class SecurityIncidentDetailView(AdminSecurityView):
    def get(self, request, incident_id):
        return Response(incident_out(incident_service.get(self.db, incident_id)))

    def put(self, request, incident_id):
        incident = incident_service.update(self.db, incident_id, parse(SecurityIncidentRequest, request))
        return Response(incident_out(incident))

    patch = put

    def delete(self, request, incident_id):
        incident_service.delete(self.db, incident_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ======================================================================= Reports
class SecurityReportListView(SecurityView):
    def get(self, request):
        return Response({"reports": [report_out(r) for r in security_report_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        payload = parse(SecurityReportRequest, request)
        report = security_report_service.generate(self.db, payload.reportType, self.actor)
        return Response(report_out(report), status=status.HTTP_201_CREATED)


class SecurityReportDetailView(SecurityView):
    def get(self, request, report_id):
        return Response(report_out(security_report_service.get(self.db, report_id)))


class SecurityReportExportView(SecurityView):
    def get(self, request, report_id):
        return Response(report_out(security_report_service.get(self.db, report_id)))


def _forbidden() -> Response:
    return Response(
        {"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN
    )
