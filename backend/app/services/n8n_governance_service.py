"""Embedded n8n Workflow Automation Studio — governance, enforcement and
audit (Sprint 21). One singleton `N8nGovernanceConfig` row governs the whole
connected instance (n8n has one workflow catalogue per instance, not one
governance boundary per workflow the way Dify has one per application). Every
write here also appends a real `N8nAuditEvent` — there is no seeded or
sample audit history, only actions a real actor took.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.n8n import N8nAuditEvent, N8nGovernanceConfig
from app.services.platform_service import record_audit

_CONFIG_FIELDS: tuple[tuple[str, str], ...] = (
    ("enabled", "enabled"),
    ("executionPolicy", "execution_policy"),
    ("requireApprovalForProduction", "require_approval_for_production"),
    ("allowWebhooks", "allow_webhooks"),
    ("allowExternalHttp", "allow_external_http"),
    ("allowCodeNodes", "allow_code_nodes"),
    ("allowCommunityNodes", "allow_community_nodes"),
    ("allowFileOperations", "allow_file_operations"),
    ("allowCredentialCreation", "allow_credential_creation"),
    ("allowWorkflowActivation", "allow_workflow_activation"),
    ("allowProductionExecution", "allow_production_execution"),
    ("maxConcurrentExecutions", "max_concurrent_executions"),
    ("maxExecutionDurationSeconds", "max_execution_duration_seconds"),
    ("dailyExecutionLimit", "daily_execution_limit"),
    ("monthlyExecutionLimit", "monthly_execution_limit"),
    ("auditLogging", "audit_logging"),
    ("piiProtection", "pii_protection"),
    ("retentionDays", "retention_days"),
)


class N8nGovernanceService:
    # -------------------------------------------------------------- config
    def get_config(self, db: Session) -> N8nGovernanceConfig:
        config = db.scalar(select(N8nGovernanceConfig).limit(1))
        if not config:
            config = N8nGovernanceConfig(config_id=public_id("n8ngov"))
            db.add(config)
            db.commit()
            db.refresh(config)
        return config

    def to_out(self, config: N8nGovernanceConfig) -> dict:
        return {
            "enabled": config.enabled,
            "executionPolicy": config.execution_policy,
            "requireApprovalForProduction": config.require_approval_for_production,
            "allowWebhooks": config.allow_webhooks,
            "allowExternalHttp": config.allow_external_http,
            "allowCodeNodes": config.allow_code_nodes,
            "allowCommunityNodes": config.allow_community_nodes,
            "allowFileOperations": config.allow_file_operations,
            "allowCredentialCreation": config.allow_credential_creation,
            "allowWorkflowActivation": config.allow_workflow_activation,
            "allowProductionExecution": config.allow_production_execution,
            "maxConcurrentExecutions": config.max_concurrent_executions,
            "maxExecutionDurationSeconds": config.max_execution_duration_seconds,
            "dailyExecutionLimit": config.daily_execution_limit,
            "monthlyExecutionLimit": config.monthly_execution_limit,
            "auditLogging": config.audit_logging,
            "piiProtection": config.pii_protection,
            "retentionDays": config.retention_days,
        }

    def save_config(self, db: Session, payload, actor: str) -> N8nGovernanceConfig:
        config = self.get_config(db)
        changes: list[str] = []

        for field, attr in _CONFIG_FIELDS:
            new_value = getattr(payload, field)
            if getattr(config, attr) != new_value:
                changes.append(f"{field} -> {new_value}")
                setattr(config, attr, new_value)

        db.commit()
        db.refresh(config)
        if changes:
            self._audit(db, "Governance policy updated", actor, "info", "; ".join(changes), resource_type="policy", resource_id=config.config_id)
            record_audit(db, actor=actor, action="n8n.governance.update", target="n8n governance policy", resource="n8n_governance_config", resource_id=config.config_id)
        return config

    # ---------------------------------------------------------- enforcement
    def check_execution_allowed(self, db: Session, *, environment: str, workflow: dict) -> tuple[bool, str]:
        config = self.get_config(db)
        if not config.enabled:
            return False, "n8n governance is disabled — no workflow may be executed."
        if config.execution_policy == "blocked":
            return False, "Execution policy blocks all n8n workflow runs."

        if environment == "production":
            if not config.allow_production_execution:
                return False, "Production execution is disabled by governance policy."
            if config.execution_policy == "approval" and config.require_approval_for_production:
                return False, "Production runs require approval. Adjust the execution policy in Governance, or request approval."

        trigger = workflow.get("trigger") or {}
        if trigger.get("type") == "webhook" and not config.allow_webhooks:
            return False, "Webhook-triggered workflows are disabled by governance policy."

        for node in workflow.get("nodes") or []:
            node_type = (node.get("type") or "").lower()
            if "code" in node_type and not config.allow_code_nodes:
                return False, f"'{workflow.get('name')}' uses a Code node, which is disabled by governance policy."
            if "n8n-nodes-community" in node_type and not config.allow_community_nodes:
                return False, f"'{workflow.get('name')}' uses a community node, which is disabled by governance policy."
            if "httprequest" in node_type and not config.allow_external_http:
                return False, f"'{workflow.get('name')}' makes external HTTP requests, which are disabled by governance policy."
            if any(marker in node_type for marker in ("readbinaryfile", "writebinaryfile", "filesystem", "spreadsheetfile")) and not config.allow_file_operations:
                return False, f"'{workflow.get('name')}' performs file operations, which are disabled by governance policy."

        return True, ""

    # --------------------------------------------------------------- audit
    def audit_log(self, db: Session, limit: int = 100) -> list[N8nAuditEvent]:
        return list(db.scalars(select(N8nAuditEvent).order_by(N8nAuditEvent.created_at.desc()).limit(limit)))

    def audit_out(self, event: N8nAuditEvent) -> dict:
        return {
            "id": event.event_id,
            "action": event.action,
            "actorName": event.actor,
            "resourceType": event.resource_type,
            "resourceId": event.resource_id,
            "resourceName": event.resource_name,
            "severity": event.severity,
            "description": event.description,
            "timestamp": event.created_at,
        }

    def _audit(
        self, db: Session, action: str, actor: str, severity: str, description: str,
        *, resource_type: str = "policy", resource_id: str = "", resource_name: str = "",
    ) -> None:
        db.add(
            N8nAuditEvent(
                event_id=public_id("n8naud"), action=action, actor=actor, severity=severity, description=description,
                resource_type=resource_type, resource_id=resource_id, resource_name=resource_name,
            )
        )
        db.commit()


n8n_governance_service = N8nGovernanceService()
