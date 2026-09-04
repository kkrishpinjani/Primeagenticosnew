"""Embedded Dify AI Application Studio — application registry, invocation and
dashboard (Sprint 20). `dify_execution_service.py` owns the execution log
once written here; `dify_knowledge_service.py` and `dify_governance_service.py`
own their own surfaces. See `app/models/dify.py` for why a connection
registry, not a mirrored app catalog, is the unit this module manages.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.dify import DifyApplication, DifyAuditEvent, DifyExecution, DifyGovernanceConfig, DifyKnowledgeBase
from app.services.event_bus import event_bus
from app.services.integrations import dify_client
from app.services.platform_service import record_audit

TERMINAL_STATUSES = ("succeeded", "failed", "cancelled")


def _now() -> datetime:
    return datetime.now(UTC)


class DifyAppService:
    # --------------------------------------------------------------- reads
    def list(self, db: Session) -> list[DifyApplication]:
        return list(db.scalars(select(DifyApplication).order_by(DifyApplication.created_at.desc())))

    def get(self, db: Session, app_id: str) -> DifyApplication:
        app = db.scalar(select(DifyApplication).where(DifyApplication.app_id == app_id))
        if not app:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Dify application '{app_id}' was not found")
        return app

    def search(self, db: Session, q: str = "") -> list[DifyApplication]:
        apps = self.list(db)
        if not q:
            return apps
        needle = q.strip().lower()
        return [
            a
            for a in apps
            if needle in a.name.lower() or needle in (a.description or "").lower() or any(needle in t.lower() for t in (a.tags or []))
        ]

    def to_out(self, app: DifyApplication) -> dict:
        average_latency = (app.total_latency_ms / app.total_executions) if app.total_executions else 0.0
        return {
            "appId": app.app_id,
            "name": app.name,
            "description": app.description,
            "mode": app.mode,
            "status": app.status,
            "visibility": app.visibility,
            "owner": app.owner,
            "workspace": app.workspace,
            "icon": app.icon,
            "iconBackground": app.icon_background,
            "baseUrl": app.base_url,
            "modelProvider": app.model_provider,
            "modelName": app.model_name,
            "tags": app.tags or [],
            "governanceStatus": app.governance_status,
            "lastPublishedAt": app.last_published_at,
            "lastInvokedAt": app.last_invoked_at,
            "totalExecutions": app.total_executions,
            "successfulExecutions": app.successful_executions,
            "failedExecutions": app.failed_executions,
            "averageLatencyMs": round(average_latency, 1),
            "totalTokens": app.total_tokens,
            "estimatedCost": round(app.estimated_cost, 4),
            "createdAt": app.created_at,
            "updatedAt": app.updated_at,
        }

    # ------------------------------------------------------------- connect
    def connect(self, db: Session, payload, actor: str) -> DifyApplication:
        """Register a connection to a real, already-existing Dify application.
        Verified live against Dify's `/parameters` endpoint before it is
        stored — a connection that cannot reach Dify is rejected, not saved
        as if it worked."""
        probe = dify_client.probe(payload.baseUrl, payload.apiKey)
        if not probe.success:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Could not connect to Dify with the given base URL / API key: {probe.detail}",
            )

        meta = dify_client.meta(payload.baseUrl, payload.apiKey) or {}
        parameters = probe.payload if isinstance(probe.payload, dict) else {}
        resolved_name = payload.name.strip() or parameters.get("opening_statement") or "Untitled Dify Application"

        app = DifyApplication(
            app_id=public_id("difyapp"),
            name=resolved_name,
            description=payload.description,
            mode=payload.mode,
            status="draft",
            visibility=payload.visibility,
            owner=actor,
            icon=payload.icon,
            icon_background=payload.iconBackground,
            base_url=payload.baseUrl.rstrip("/"),
            api_key=payload.apiKey,
            dataset_api_key=payload.datasetApiKey,
            model_provider=(meta.get("tool_icons") and "dify") or "",
            tags=payload.tags,
        )
        db.add(app)
        db.flush()

        db.add(
            DifyGovernanceConfig(
                config_id=public_id("difygov"),
                app_id=app.app_id,
            )
        )
        db.commit()
        db.refresh(app)

        self._audit(db, app.app_id, "Application connected", actor, "info", f"Connected '{app.name}' at {app.base_url}")
        event_bus.publish(
            f"Connected Dify application '{app.name}'",
            channel="platform",
            level="success",
            source="dify",
            meta={"appId": app.app_id, "mode": app.mode},
        )
        record_audit(db, actor=actor, action="dify.app.connect", target=app.name, resource="dify_application", resource_id=app.app_id)
        return app

    # -------------------------------------------------------------- update
    def update(self, db: Session, app_id: str, payload, actor: str) -> DifyApplication:
        app = self.get(db, app_id)
        changes: list[str] = []

        if payload.name is not None and payload.name.strip():
            app.name = payload.name.strip()
        if payload.description is not None:
            app.description = payload.description
        if payload.visibility is not None:
            app.visibility = payload.visibility
        if payload.modelProvider is not None:
            app.model_provider = payload.modelProvider
        if payload.modelName is not None:
            app.model_name = payload.modelName
        if payload.tags is not None:
            app.tags = payload.tags

        if payload.baseUrl or payload.apiKey:
            new_base = (payload.baseUrl or app.base_url).rstrip("/")
            new_key = payload.apiKey or app.api_key
            probe = dify_client.probe(new_base, new_key)
            if not probe.success:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Could not verify the updated connection: {probe.detail}",
                )
            app.base_url, app.api_key = new_base, new_key
            changes.append("connection credentials rotated")
        if payload.datasetApiKey is not None:
            app.dataset_api_key = payload.datasetApiKey

        db.commit()
        db.refresh(app)
        if changes:
            self._audit(db, app.app_id, "Application updated", actor, "info", "; ".join(changes))
        return app

    def delete(self, db: Session, app_id: str, actor: str) -> None:
        app = self.get(db, app_id)
        name = app.name
        db.delete(app)
        db.commit()
        record_audit(db, actor=actor, action="dify.app.delete", target=name, resource="dify_application", resource_id=app_id)

    def publish(self, db: Session, app_id: str, actor: str) -> DifyApplication:
        app = self.get(db, app_id)
        app.status = "published"
        app.last_published_at = _now()
        db.commit()
        db.refresh(app)
        self._audit(db, app.app_id, "Application published", actor, "info", f"'{app.name}' is now visible to its workspace")
        return app

    def disable(self, db: Session, app_id: str, actor: str) -> DifyApplication:
        app = self.get(db, app_id)
        app.status = "disabled"
        db.commit()
        db.refresh(app)
        self._audit(db, app.app_id, "Application disabled", actor, "warning", f"'{app.name}' can no longer be invoked from AgenticOS")
        return app

    # ------------------------------------------------------------ dashboard
    def dashboard(self, db: Session) -> dict:
        apps = self.list(db)
        total_executions = sum(a.total_executions for a in apps)
        successful = sum(a.successful_executions for a in apps)
        failed = sum(a.failed_executions for a in apps)
        total_tokens = sum(a.total_tokens for a in apps)
        total_latency = sum(a.total_latency_ms for a in apps)
        estimated_cost = sum(a.estimated_cost for a in apps)
        knowledge_bases = db.scalar(select(func.count()).select_from(DifyKnowledgeBase)) or 0

        return {
            "totalApps": len(apps),
            "publishedApps": sum(1 for a in apps if a.status == "published"),
            "activeApps": sum(1 for a in apps if a.status in ("published", "draft")),
            "totalExecutions": total_executions,
            "successfulExecutions": successful,
            "failedExecutions": failed,
            "successRate": round((successful / total_executions) * 100, 1) if total_executions else 0.0,
            "averageLatencyMs": round(total_latency / total_executions, 1) if total_executions else 0.0,
            "totalTokens": total_tokens,
            "estimatedCost": round(estimated_cost, 4),
            "totalKnowledgeBases": knowledge_bases,
            "governanceApproved": sum(1 for a in apps if a.governance_status == "approved"),
            "governancePending": sum(1 for a in apps if a.governance_status in ("not-reviewed", "in-review")),
        }

    # ------------------------------------------------------------- invoke
    def invoke(self, db: Session, app_id: str, payload, actor: str) -> dict:
        app = self.get(db, app_id)

        if app.status in ("disabled", "archived"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail=f"'{app.name}' is {app.status} and cannot be invoked."
            )

        governance = db.scalar(select(DifyGovernanceConfig).where(DifyGovernanceConfig.app_id == app_id))
        if governance and not governance.enabled:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"Governance has disabled '{app.name}'.")
        if governance and governance.execution_policy == "blocked":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"Execution policy blocks '{app.name}'.")
        if (
            governance
            and governance.execution_policy == "approval"
            and governance.environment == "production"
            and governance.require_approval_for_production
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"'{app.name}' requires approval before running in production. Adjust its execution policy in Governance.",
            )

        started_at = _now()
        result = dify_client.invoke(
            base_url=app.base_url,
            api_key=app.api_key,
            mode=app.mode,
            inputs=payload.input,
            query=payload.query,
            user=payload.user or actor,
            conversation_id=payload.conversationId,
        )
        completed_at = _now()
        duration_ms = int((completed_at - started_at).total_seconds() * 1000)

        body = result.payload if isinstance(result.payload, dict) else {}
        usage = body.get("metadata", {}).get("usage", {}) if isinstance(body.get("metadata"), dict) else {}
        answer = body.get("answer") or ""
        if not answer and isinstance(body.get("data"), dict):
            outputs = body["data"].get("outputs")
            answer = outputs if isinstance(outputs, str) else (str(outputs) if outputs is not None else "")
        total_tokens = int(usage.get("total_tokens") or body.get("data", {}).get("total_tokens", 0) or 0)

        execution = DifyExecution(
            execution_id=public_id("difyexec"),
            app_id=app.app_id,
            status="succeeded" if result.success else "failed",
            started_at=started_at,
            completed_at=completed_at,
            duration_ms=duration_ms,
            input_tokens=int(usage.get("prompt_tokens", 0) or 0),
            output_tokens=int(usage.get("completion_tokens", 0) or 0),
            total_tokens=total_tokens,
            estimated_cost=float(usage.get("total_price") or 0.0),
            error_message="" if result.success else result.detail,
            triggered_by="api" if payload.source in ("agent", "workflow", "n8n", "api", "scheduled") else "user",
            actor=actor,
            conversation_id=body.get("conversation_id") or "",
            dify_task_id=body.get("task_id") or body.get("workflow_run_id") or "",
            inputs=payload.input,
            query=payload.query,
            output=answer if isinstance(answer, str) else str(answer),
        )
        db.add(execution)

        app.total_executions += 1
        if result.success:
            app.successful_executions += 1
        else:
            app.failed_executions += 1
        app.total_tokens += total_tokens
        app.total_latency_ms += duration_ms
        app.estimated_cost += float(usage.get("total_price") or 0.0)
        app.last_invoked_at = completed_at
        db.commit()
        db.refresh(execution)

        return {
            "executionId": execution.execution_id,
            "status": execution.status,
            "output": execution.output,
            "error": execution.error_message,
            "conversationId": execution.conversation_id,
            "model": execution.model,
            "totalTokens": execution.total_tokens,
            "durationMs": execution.duration_ms,
            "startedAt": execution.started_at,
            "completedAt": execution.completed_at,
            "traceId": execution.trace_id,
        }

    # ------------------------------------------------------------ helpers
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


dify_app_service = DifyAppService()
