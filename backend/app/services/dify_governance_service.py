"""Embedded Dify AI Application Studio — governance, connection health and
audit (Sprint 20). One `DifyGovernanceConfig` row per `DifyApplication`
(created with defaults in `dify_app_service.connect`); every write here also
appends a real `DifyAuditEvent`, which is what `DifyGovernance`'s Audit Log
tab reads — there is no seeded/sample audit history, only actions a real
actor took.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.dify import DifyApplication, DifyAuditEvent, DifyGovernanceConfig
from app.services.integrations import dify_client
from app.services.platform_service import record_audit


class DifyGovernanceService:
    # -------------------------------------------------------------- config
    def get_config(self, db: Session, app_id: str) -> DifyGovernanceConfig:
        config = db.scalar(select(DifyGovernanceConfig).where(DifyGovernanceConfig.app_id == app_id))
        if not config:
            # Every application gets a default row at connect-time; a missing
            # one means the app itself does not exist.
            db.scalar(select(DifyApplication).where(DifyApplication.app_id == app_id)) or self._missing(app_id)
            config = DifyGovernanceConfig(config_id=public_id("difygov"), app_id=app_id)
            db.add(config)
            db.commit()
            db.refresh(config)
        return config

    def _missing(self, app_id: str):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Dify application '{app_id}' was not found")

    def to_out(self, config: DifyGovernanceConfig) -> dict:
        return {
            "appId": config.app_id,
            "enabled": config.enabled,
            "environment": config.environment,
            "executionPolicy": config.execution_policy,
            "requireApprovalForProduction": config.require_approval_for_production,
            "maxConcurrentExecutions": config.max_concurrent_executions,
            "maxExecutionDuration": config.max_execution_duration,
            "dailyExecutionLimit": config.daily_execution_limit,
            "monthlyTokenLimit": config.monthly_token_limit,
            "allowedModels": config.allowed_models or [],
            "allowExternalKnowledge": config.allow_external_knowledge,
            "allowTools": config.allow_tools,
            "allowFileUpload": config.allow_file_upload,
            "allowWebAccess": config.allow_web_access,
            "piiProtection": config.pii_protection,
            "auditLogging": config.audit_logging,
            "retentionDays": config.retention_days,
        }

    def save_config(self, db: Session, app_id: str, payload, actor: str) -> DifyGovernanceConfig:
        config = self.get_config(db, app_id)
        changes: list[str] = []

        for field, attr in (
            ("enabled", "enabled"),
            ("environment", "environment"),
            ("executionPolicy", "execution_policy"),
            ("requireApprovalForProduction", "require_approval_for_production"),
            ("maxConcurrentExecutions", "max_concurrent_executions"),
            ("maxExecutionDuration", "max_execution_duration"),
            ("dailyExecutionLimit", "daily_execution_limit"),
            ("monthlyTokenLimit", "monthly_token_limit"),
            ("allowedModels", "allowed_models"),
            ("allowExternalKnowledge", "allow_external_knowledge"),
            ("allowTools", "allow_tools"),
            ("allowFileUpload", "allow_file_upload"),
            ("allowWebAccess", "allow_web_access"),
            ("piiProtection", "pii_protection"),
            ("auditLogging", "audit_logging"),
            ("retentionDays", "retention_days"),
        ):
            new_value = getattr(payload, field)
            if getattr(config, attr) != new_value:
                changes.append(f"{field} -> {new_value}")
                setattr(config, attr, new_value)

        db.commit()
        db.refresh(config)

        if changes:
            self._audit(db, app_id, "Governance policy updated", actor, "info", "; ".join(changes))
            record_audit(db, actor=actor, action="dify.governance.update", target=app_id, resource="dify_governance_config", resource_id=config.config_id)
        return config

    def result(self, db: Session, app_id: str) -> dict:
        app = db.scalar(select(DifyApplication).where(DifyApplication.app_id == app_id)) or self._missing(app_id)
        config = self.get_config(db, app_id)
        checks = [
            config.enabled,
            config.execution_policy != "blocked",
            config.audit_logging,
            config.pii_protection,
            not config.allow_web_access or config.environment != "production",
        ]
        passed = sum(1 for c in checks if c)
        return {
            "appId": app_id,
            "status": app.governance_status,
            "policyCount": len(checks),
            "passedPolicies": passed,
            "failedPolicies": len(checks) - passed,
            "warnings": 1 if config.execution_policy == "approval" else 0,
            "lastReviewedAt": app.updated_at,
            "reviewer": app.owner,
        }

    def submit_for_review(self, db: Session, app_id: str, actor: str) -> dict:
        app = db.scalar(select(DifyApplication).where(DifyApplication.app_id == app_id)) or self._missing(app_id)
        config = self.get_config(db, app_id)
        checks_passed = config.enabled and config.execution_policy != "blocked" and config.audit_logging
        app.governance_status = "approved" if checks_passed else "in-review"
        db.commit()
        db.refresh(app)
        self._audit(
            db, app_id, "Submitted for governance review", actor,
            "info" if checks_passed else "warning",
            f"Automated review: {'approved' if checks_passed else 'needs attention — audit logging or execution policy'}",
        )
        return self.result(db, app_id)

    # ------------------------------------------------------------- actions
    def test_connection(self, db: Session, app_id: str, actor: str) -> dict:
        app = db.scalar(select(DifyApplication).where(DifyApplication.app_id == app_id)) or self._missing(app_id)
        probe = dify_client.probe(app.base_url, app.api_key)
        self._audit(
            db, app_id, "Connection tested", actor,
            "info" if probe.success else "critical",
            probe.detail,
        )
        return {"connected": probe.success, "detail": probe.detail}

    def rotate_key(self, db: Session, app_id: str, new_api_key: str, actor: str) -> DifyApplication:
        app = db.scalar(select(DifyApplication).where(DifyApplication.app_id == app_id)) or self._missing(app_id)
        probe = dify_client.probe(app.base_url, new_api_key)
        if not probe.success:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"The new API key does not work: {probe.detail}")
        app.api_key = new_api_key
        db.commit()
        db.refresh(app)
        self._audit(db, app_id, "API key rotated", actor, "warning", "The Service API key for this application was replaced.")
        record_audit(db, actor=actor, action="dify.app.rotate_key", target=app.name, resource="dify_application", resource_id=app_id)
        return app

    # --------------------------------------------------------------- audit
    def audit_log(self, db: Session, app_id: str | None = None, limit: int = 100) -> list[DifyAuditEvent]:
        query = select(DifyAuditEvent)
        if app_id:
            query = query.where(DifyAuditEvent.app_id == app_id)
        return list(db.scalars(query.order_by(DifyAuditEvent.created_at.desc()).limit(limit)))

    def audit_out(self, event: DifyAuditEvent) -> dict:
        return {
            "eventId": event.event_id,
            "appId": event.app_id,
            "action": event.action,
            "actor": event.actor,
            "severity": event.severity,
            "description": event.description,
            "createdAt": event.created_at,
        }

    def _audit(self, db: Session, app_id: str, action: str, actor: str, severity: str, description: str) -> None:
        db.add(
            DifyAuditEvent(
                event_id=public_id("difyaud"),
                app_id=app_id,
                action=action,
                actor=actor,
                severity=severity,
                description=description,
            )
        )
        db.commit()


dify_governance_service = DifyGovernanceService()
