"""Prompt & Model Security (Sprint 14).

Prompt injection, jailbreak, toxicity, PII and secrets findings are not
re-detected here — they are real `observability.SafetyEvent` rows Sprint
9/10's `guardrail_service` already scans real agent/workflow run content
for. This module reads that same real data through a security lens and adds
one genuinely new computation: a 0-100 prompt risk score derived from real,
currently-unresolved `GuardrailViolation` severities.

Model & API security posture is derived live from real `platform.ApiKey`,
`llmops.ModelDeployment`, `llmops.AIModel`, `llmops.EvaluationRun` and
`governance.ModelApproval` rows — the same "derive, don't duplicate"
reasoning `app/models/security.py`'s module docstring documents.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.governance import ModelApproval
from app.models.llmops import AIModel, EvaluationRun, ModelDeployment
from app.models.observability import SafetyEvent
from app.models.platform import ApiKey
from app.services.guardrail_service import guardrail_service

_PROMPT_CATEGORIES = ("Prompt Injection", "Jailbreak Attempt", "Toxicity")
_PII_CATEGORIES = ("PII Exposure", "Sensitive Content")

_SEVERITY_WEIGHT = {"Critical": 25, "High": 12, "Medium": 5, "Low": 1}


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class PromptSecurityService:
    def findings(self, db: Session, categories: tuple[str, ...]) -> list[dict]:
        events = guardrail_service.events(db, limit=500)
        out = []
        for event in events:
            if event.category in categories:
                out.append(guardrail_service.event_out(event))
        return out

    def prompt_findings(self, db: Session) -> list[dict]:
        return self.findings(db, _PROMPT_CATEGORIES)

    def pii_findings(self, db: Session) -> list[dict]:
        return self.findings(db, _PII_CATEGORIES)

    def risk_score(self, db: Session) -> dict:
        violations = guardrail_service.violations(db, limit=1000)
        unresolved = [v for v in violations if not v.resolved]
        penalty = sum(_SEVERITY_WEIGHT.get(v.severity, 0) for v in unresolved)
        score = max(0.0, 100.0 - penalty)

        recent_events = list(
            db.scalars(
                select(SafetyEvent).where(
                    SafetyEvent.detected_at >= _utcnow() - timedelta(days=30)
                )
            )
        )
        injection = sum(1 for e in recent_events if e.category == "Prompt Injection")
        jailbreak = sum(1 for e in recent_events if e.category == "Jailbreak Attempt")
        toxic = sum(1 for e in recent_events if e.category == "Toxicity")

        return {
            "riskScore": round(score, 1),
            "injectionAttempts": injection,
            "jailbreakAttempts": jailbreak,
            "toxicFindings": toxic,
            "unresolvedViolations": len(unresolved),
        }

    def scan_prompt(self, prompt_text: str) -> dict:
        """On-demand scan of arbitrary text through the same real regex/
        keyword scanner `guardrail_service.scan_recent()` runs against real
        agent/workflow content — nothing here is simulated, and nothing is
        persisted (this is a what-if check, not a real run)."""
        raw_findings = guardrail_service.scan_text(prompt_text)
        findings = [
            {"category": category, "severity": severity, "message": message}
            for category, severity, message in raw_findings
        ]
        return {"safe": len(findings) == 0, "findings": findings}

    def violations(self, db: Session) -> list[dict]:
        return [guardrail_service.violation_out(v) for v in guardrail_service.violations(db)]

    def resolve_violation(self, db: Session, violation_id: str, user: str) -> dict:
        violation = guardrail_service.resolve(db, violation_id, user)
        if not violation:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Violation '{violation_id}' was not found",
            )
        return guardrail_service.violation_out(violation)

    def model_api_security(self, db: Session) -> dict:
        api_keys = list(db.scalars(select(ApiKey)))
        now = _utcnow()
        stale_cutoff = now - timedelta(days=90)

        key_rows = []
        without_expiry = 0
        stale = 0
        revoked = 0
        for key in api_keys:
            has_expiry = key.expires_at is not None
            if not has_expiry and not key.revoked:
                without_expiry += 1
            last_active = key.last_used_at or key.created_at
            is_stale = (not key.revoked) and last_active < stale_cutoff
            if is_stale:
                stale += 1
            if key.revoked:
                revoked += 1
            key_rows.append(
                {
                    "keyId": key.key_id,
                    "name": key.name,
                    "hasExpiry": has_expiry,
                    "stale": is_stale,
                    "revoked": key.revoked,
                    "lastUsedAt": key.last_used_at,
                    "expiresAt": key.expires_at,
                }
            )

        deployments = list(db.scalars(select(ModelDeployment)))
        models = {m.model_id: m for m in db.scalars(select(AIModel))}
        pending_by_model = {
            a.model_id
            for a in db.scalars(select(ModelApproval).where(ModelApproval.status == "Pending"))
        }
        # `select(EvaluationRun.model_id)` selects a single column, so
        # `scalars()` already yields the raw model_id strings, not rows.
        evaluated_model_ids = set(db.scalars(select(EvaluationRun.model_id).distinct()))

        deployment_rows = []
        failed = 0
        pending_count = 0
        for deployment in deployments:
            model = models.get(deployment.model_id)
            is_pending = deployment.model_id in pending_by_model
            is_evaluated = deployment.model_id in evaluated_model_ids
            if deployment.status == "Failed":
                failed += 1
            if is_pending:
                pending_count += 1
            deployment_rows.append(
                {
                    "deploymentId": deployment.deployment_id,
                    "modelId": deployment.model_id,
                    "modelName": model.name if model else deployment.model_id,
                    "target": deployment.target,
                    "status": deployment.status,
                    "pendingApproval": is_pending,
                    "evaluated": is_evaluated,
                }
            )

        unevaluated = sum(1 for m in models.values() if m.model_id not in evaluated_model_ids)

        return {
            "totalApiKeys": len(api_keys),
            "keysWithoutExpiry": without_expiry,
            "staleKeys": stale,
            "revokedKeys": revoked,
            "totalDeployments": len(deployments),
            "failedDeployments": failed,
            "pendingApprovals": pending_count,
            "unevaluatedModels": unevaluated,
            "apiKeys": key_rows,
            "deployments": deployment_rows,
        }


prompt_security_service = PromptSecurityService()
