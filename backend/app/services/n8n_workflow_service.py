"""Embedded n8n Workflow Automation Studio — connection registry and
workflow catalogue (Sprint 21). `n8n_execution_service.py` owns execution
history and invocation, `n8n_governance_service.py` owns policy/audit, and
`n8n_credential_service.py` owns credential metadata. See
`app/models/n8n.py` for why workflows are read live from n8n's real REST API
rather than mirrored into a local table.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.n8n import N8nAuditEvent, N8nConnection
from app.services.event_bus import event_bus
from app.services.integrations import n8n_client
from app.services.platform_service import record_audit


def _now() -> datetime:
    return datetime.now(UTC)


class N8nWorkflowService:
    # ------------------------------------------------------------ connection
    def get_connection(self, db: Session) -> N8nConnection:
        conn = db.scalar(select(N8nConnection).limit(1))
        if not conn:
            conn = N8nConnection(connection_id=public_id("n8nconn"), name="n8n", display_name="n8n")
            db.add(conn)
            db.commit()
            db.refresh(conn)
        return conn

    def instance_out(self, conn: N8nConnection) -> dict:
        return {
            "id": conn.connection_id,
            "name": conn.name,
            "displayName": conn.display_name,
            "baseUrl": conn.base_url,
            "version": conn.version,
            "status": conn.status,
            "environment": conn.environment,
            "enabled": conn.enabled,
            "whiteLabelled": conn.white_labelled,
            "lastHealthCheckAt": conn.last_health_check_at,
            "createdAt": conn.created_at,
            "updatedAt": conn.updated_at,
        }

    def update_connection(self, db: Session, payload, actor: str) -> N8nConnection:
        conn = self.get_connection(db)
        changes: list[str] = []

        if payload.baseUrl or payload.apiKey is not None:
            new_base = (payload.baseUrl or conn.base_url).rstrip("/")
            new_key = payload.apiKey if payload.apiKey is not None else conn.api_key
            probe = n8n_client.probe(new_base, new_key)
            if not probe.success:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Could not verify the n8n connection: {probe.detail}",
                )
            conn.base_url, conn.api_key = new_base, new_key
            conn.status = "connected"
            conn.last_health_check_at = _now()
            changes.append("connection credentials updated")
            event_bus.publish(
                f"Connected n8n at {conn.base_url}", channel="platform", level="success", source="n8n", meta={"connectionId": conn.connection_id},
            )
        if payload.environment is not None:
            conn.environment = payload.environment
            changes.append(f"environment -> {payload.environment}")
        if payload.enabled is not None:
            conn.enabled = payload.enabled
            changes.append(f"enabled -> {payload.enabled}")

        db.commit()
        db.refresh(conn)
        if changes:
            self._audit(db, "Connection updated", actor, "info", "; ".join(changes), resource_type="instance", resource_id=conn.connection_id)
            record_audit(db, actor=actor, action="n8n.connection.update", target=conn.name, resource="n8n_connection", resource_id=conn.connection_id)
        return conn

    def test_connection(self, db: Session, actor: str) -> dict:
        conn = self.get_connection(db)
        if not conn.base_url:
            return {"connected": False, "detail": "No n8n base URL is configured. Set it in Governance → Connection."}
        probe = n8n_client.probe(conn.base_url, conn.api_key)
        conn.status = "connected" if probe.success else "degraded"
        conn.last_health_check_at = _now()
        db.commit()
        self._audit(
            db, "Connection tested", actor, "info" if probe.success else "warning", probe.detail,
            resource_type="instance", resource_id=conn.connection_id,
        )
        return {"connected": probe.success, "detail": probe.detail}

    def health(self, db: Session) -> dict:
        conn = self.get_connection(db)
        checked_at = _now()
        if not conn.base_url:
            return {
                "connected": False, "status": "offline", "version": "", "latencyMs": None,
                "message": "n8n is not configured. Connect it from Governance → Connection.", "checkedAt": checked_at,
            }
        started = _now()
        probe = n8n_client.probe(conn.base_url, conn.api_key)
        latency_ms = (datetime.now(UTC) - started).total_seconds() * 1000
        conn.status = "connected" if probe.success else "degraded"
        conn.last_health_check_at = checked_at
        db.commit()
        return {
            "connected": probe.success,
            "status": "healthy" if probe.success else "degraded",
            "version": conn.version,
            "latencyMs": round(latency_ms, 1),
            "message": probe.detail,
            "checkedAt": checked_at,
        }

    # ------------------------------------------------------------ workflows
    def list_workflows(self, db: Session, *, search: str = "", status_filter: str = "", active: bool | None = None) -> list[dict]:
        conn = self.get_connection(db)
        if not (conn.base_url and conn.enabled):
            return []
        result = n8n_client.list_workflows(base_url=conn.base_url, api_key=conn.api_key, active=active)
        if not result.success:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Could not reach n8n: {result.detail}")
        stats = self._execution_stats_by_workflow(conn)
        workflows = [self._finalize(self._map_workflow(w), conn, stats) for w in self._extract_items(result.payload)]
        if search:
            needle = search.strip().lower()
            workflows = [w for w in workflows if needle in w["name"].lower() or needle in (w.get("description") or "").lower()]
        if status_filter:
            workflows = [w for w in workflows if w["status"] == status_filter]
        # Pin the "Demo N - ..." showcase workflows on top (in numeric order),
        # then the remaining active workflows, then everything else by name.
        workflows.sort(key=lambda w: (
            not w["name"].lower().startswith("demo "),
            w["name"] if w["name"].lower().startswith("demo ") else "",
            w["status"] != "active",
            w["name"].lower(),
        ))
        return workflows

    def get_workflow(self, db: Session, workflow_id: str) -> dict:
        conn = self.get_connection(db)
        if not conn.base_url:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="n8n is not connected.")
        result = n8n_client.get_workflow(base_url=conn.base_url, api_key=conn.api_key, workflow_id=workflow_id)
        if not result.success:
            code = status.HTTP_404_NOT_FOUND if result.status_code == 404 else status.HTTP_502_BAD_GATEWAY
            raise HTTPException(status_code=code, detail=f"Could not fetch workflow '{workflow_id}': {result.detail}")
        stats = self._execution_stats_by_workflow(conn, workflow_id=workflow_id)
        return self._finalize(self._map_workflow(result.payload), conn, stats)

    def create_workflow(self, db: Session, payload, actor: str) -> dict:
        conn = self.get_connection(db)
        self._require_connected(conn)
        body = {"name": payload.name, "nodes": payload.nodes, "connections": payload.connections or {}, "settings": payload.settings or {}}
        result = n8n_client.create_workflow(base_url=conn.base_url, api_key=conn.api_key, payload=body)
        if not result.success:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"n8n rejected the new workflow: {result.detail}")
        workflow = self._finalize(self._map_workflow(result.payload), conn)
        self._audit(
            db, "Workflow created", actor, "info", f"Created workflow '{workflow['name']}'",
            resource_type="workflow", resource_id=workflow["id"], resource_name=workflow["name"],
        )
        record_audit(db, actor=actor, action="n8n.workflow.create", target=workflow["name"], resource="n8n_workflow", resource_id=workflow["id"])
        return workflow

    def update_workflow(self, db: Session, workflow_id: str, payload, actor: str) -> dict:
        conn = self.get_connection(db)
        self._require_connected(conn)
        current = n8n_client.get_workflow(base_url=conn.base_url, api_key=conn.api_key, workflow_id=workflow_id)
        if not current.success:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Workflow '{workflow_id}' was not found")
        body = dict(current.payload)
        if payload.name is not None:
            body["name"] = payload.name
        if payload.nodes is not None:
            body["nodes"] = payload.nodes
        if payload.connections is not None:
            body["connections"] = payload.connections
        if payload.settings is not None:
            body["settings"] = payload.settings
        for key in ("id", "createdAt", "updatedAt", "active", "tags", "versionId", "meta"):
            body.pop(key, None)
        result = n8n_client.update_workflow(base_url=conn.base_url, api_key=conn.api_key, workflow_id=workflow_id, payload=body)
        if not result.success:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"n8n rejected the update: {result.detail}")
        workflow = self._finalize(self._map_workflow(result.payload), conn)
        self._audit(
            db, "Workflow updated", actor, "info", f"Updated workflow '{workflow['name']}'",
            resource_type="workflow", resource_id=workflow_id, resource_name=workflow["name"],
        )
        record_audit(db, actor=actor, action="n8n.workflow.update", target=workflow["name"], resource="n8n_workflow", resource_id=workflow_id)
        return workflow

    def delete_workflow(self, db: Session, workflow_id: str, actor: str) -> None:
        conn = self.get_connection(db)
        self._require_connected(conn)
        result = n8n_client.delete_workflow(base_url=conn.base_url, api_key=conn.api_key, workflow_id=workflow_id)
        if not result.success:
            code = status.HTTP_404_NOT_FOUND if result.status_code == 404 else status.HTTP_502_BAD_GATEWAY
            raise HTTPException(status_code=code, detail=f"Could not delete workflow '{workflow_id}': {result.detail}")
        self._audit(db, "Workflow deleted", actor, "warning", f"Deleted workflow '{workflow_id}'", resource_type="workflow", resource_id=workflow_id)
        record_audit(db, actor=actor, action="n8n.workflow.delete", target=workflow_id, resource="n8n_workflow", resource_id=workflow_id)

    def set_active(self, db: Session, workflow_id: str, active: bool, actor: str) -> dict:
        conn = self.get_connection(db)
        self._require_connected(conn)
        governance_ok, reason = self._governance_allows_activation(db)
        if active and not governance_ok:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=reason)
        call = n8n_client.activate_workflow if active else n8n_client.deactivate_workflow
        result = call(base_url=conn.base_url, api_key=conn.api_key, workflow_id=workflow_id)
        if not result.success:
            code = status.HTTP_404_NOT_FOUND if result.status_code == 404 else status.HTTP_502_BAD_GATEWAY
            verb = "activate" if active else "deactivate"
            raise HTTPException(status_code=code, detail=f"Could not {verb} workflow '{workflow_id}': {result.detail}")
        workflow = self._finalize(self._map_workflow(result.payload), conn)
        verb_label = "activated" if active else "deactivated"
        self._audit(
            db, f"Workflow {verb_label}", actor, "info", workflow["name"],
            resource_type="workflow", resource_id=workflow_id, resource_name=workflow["name"],
        )
        record_audit(db, actor=actor, action=f"n8n.workflow.{verb_label}", target=workflow["name"], resource="n8n_workflow", resource_id=workflow_id)
        return workflow

    def _governance_allows_activation(self, db: Session) -> tuple[bool, str]:
        from app.services.n8n_governance_service import n8n_governance_service

        config = n8n_governance_service.get_config(db)
        if not config.allow_workflow_activation:
            return False, "Activating workflows is disabled by governance policy."
        return True, ""

    # -------------------------------------------------------------- catalog
    def projects(self, db: Session) -> list[dict]:
        # n8n's public API only exposes `/projects` on Enterprise plans; the
        # Community Edition this platform ships with has none, so a single
        # implicit "default" project is reported — real, not fabricated,
        # since every workflow above genuinely belongs to it on a
        # non-Enterprise instance.
        workflows = self.list_workflows(db)
        if not workflows:
            return []
        return [{"id": "default", "name": "n8n", "type": "team", "workflowCount": len(workflows)}]

    def users(self, db: Session) -> list[dict]:
        return []  # n8n's public API does not expose user listing without Enterprise SSO/LDAP.

    def tags(self, db: Session) -> list[dict]:
        seen: dict[str, dict] = {}
        for workflow in self.list_workflows(db):
            for tag in workflow.get("tags", []):
                seen[tag["id"]] = tag
        return list(seen.values())

    def webhooks(self, db: Session, workflow_id: str = "") -> list[dict]:
        workflows = [self.get_workflow(db, workflow_id)] if workflow_id else self.list_workflows(db)
        hooks = []
        for workflow in workflows:
            trigger = workflow.get("trigger")
            if trigger and trigger.get("type") == "webhook" and trigger.get("webhookPath"):
                hooks.append({
                    "id": f"wh_{workflow['id']}",
                    "workflowId": workflow["id"],
                    "workflowName": workflow["name"],
                    "path": trigger["webhookPath"],
                    "method": "POST",
                    "active": workflow["active"],
                })
        return hooks

    def dashboard(self, db: Session) -> dict:
        from app.services.n8n_credential_service import n8n_credential_service
        from app.services.n8n_execution_service import n8n_execution_service

        conn = self.get_connection(db)
        workflows = self.list_workflows(db)
        active = sum(1 for w in workflows if w["active"])
        metrics = n8n_execution_service.today_metrics(db, conn)
        return {
            "activeWorkflows": active,
            "inactiveWorkflows": len(workflows) - active,
            **metrics,
            "totalCredentials": len(n8n_credential_service.list_credentials(db)),
            "connected": conn.status == "connected",
        }

    def search(self, db: Session, query: str) -> dict:
        workflows = self.list_workflows(db, search=query)
        return {"workflows": workflows, "executions": [], "credentials": [], "total": len(workflows)}

    # ------------------------------------------------------------- helpers
    def _require_connected(self, conn: N8nConnection) -> None:
        if not conn.base_url:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="n8n is not connected. Configure it in Governance → Connection.")
        if not conn.enabled:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="The n8n connection is disabled.")

    @staticmethod
    def _extract_items(payload) -> list[dict]:
        if isinstance(payload, dict):
            data = payload.get("data")
            if isinstance(data, list):
                return data
            return []
        return payload if isinstance(payload, list) else []

    def _finalize(self, workflow: dict, conn: N8nConnection, stats: dict[str, dict] | None = None) -> dict:
        workflow["environment"] = conn.environment
        if stats is not None:
            workflow.update(stats.get(workflow["id"], {}))
        return workflow

    def _execution_stats_by_workflow(self, conn: N8nConnection, *, workflow_id: str = "") -> dict[str, dict]:
        """Real per-workflow execution stats (count/success rate/avg duration/
        last run), aggregated from n8n's own execution history in one call —
        not the always-empty placeholders `_map_workflow` starts with."""
        from app.services.n8n_execution_service import n8n_execution_service

        if not (conn.base_url and conn.enabled):
            return {}
        result = n8n_client.list_executions(base_url=conn.base_url, api_key=conn.api_key, limit=250, workflow_id=workflow_id)
        if not result.success:
            return {}

        grouped: dict[str, list[dict]] = {}
        for raw in self._extract_items(result.payload):
            execution = n8n_execution_service._map_execution(raw)
            grouped.setdefault(execution["workflowId"], []).append(execution)

        stats: dict[str, dict] = {}
        for wf_id, executions in grouped.items():
            completed = [e for e in executions if e["status"] in ("success", "failed")]
            successful = [e for e in completed if e["status"] == "success"]
            durations = [e["durationMs"] for e in completed if e.get("durationMs")]
            stats[wf_id] = {
                "executionCount": len(executions),
                "successfulExecutions": len(successful),
                "failedExecutions": len(completed) - len(successful),
                "successRate": round(len(successful) / len(completed) * 100, 1) if completed else 0.0,
                "averageExecutionTimeMs": round(sum(durations) / len(durations), 1) if durations else 0.0,
                # n8n's execution list is newest-first.
                "lastExecutionAt": executions[0]["startedAt"],
            }
        return stats

    def _map_workflow(self, raw: dict) -> dict:
        nodes = raw.get("nodes") or []
        connections_raw = raw.get("connections") or {}
        connections: list[dict] = []
        for source_node, outputs in connections_raw.items():
            for output_type, branches in (outputs or {}).items():
                for branch in branches or []:
                    for index, edge in enumerate(branch or []):
                        connections.append({
                            "sourceNode": source_node,
                            "sourceOutput": output_type,
                            "targetNode": edge.get("node", ""),
                            "targetInput": edge.get("type", "main"),
                            "index": edge.get("index", index),
                        })
        active = bool(raw.get("active"))
        settings_raw = raw.get("settings") or {}
        return {
            "id": str(raw.get("id", "")),
            "name": raw.get("name") or "Untitled workflow",
            "description": "",
            "active": active,
            "status": "active" if active else "inactive",
            "ownerId": "",
            "ownerName": "",
            "tags": [
                {"id": str(t.get("id", t.get("name", ""))), "name": t.get("name", ""), "color": ""}
                for t in (raw.get("tags") or [])
            ],
            "nodes": [self._map_node(n) for n in nodes],
            "connections": connections,
            "trigger": self._infer_trigger(nodes),
            "settings": (
                {
                    "saveExecutionProgress": settings_raw.get("saveExecutionProgress"),
                    "saveManualExecutions": settings_raw.get("saveManualExecutions"),
                    "executionTimeout": settings_raw.get("executionTimeout"),
                    "timezone": settings_raw.get("timezone", ""),
                }
                if settings_raw
                else None
            ),
            "executionCount": 0,
            "successfulExecutions": 0,
            "failedExecutions": 0,
            "successRate": 0.0,
            "averageExecutionTimeMs": 0.0,
            "lastExecutionAt": None,
            "createdAt": raw.get("createdAt") or _now().isoformat(),
            "updatedAt": raw.get("updatedAt") or _now().isoformat(),
        }

    @staticmethod
    def _map_node(node: dict) -> dict:
        # n8n's raw `connections` object keys edges by node *name*, not the
        # node's internal id — using name as our own node id here keeps
        # `_map_workflow`'s edges pointing at the same identifiers the nodes
        # carry, instead of a mismatch between an internal UUID and a name.
        position = node.get("position") or [0, 0]
        return {
            "id": node.get("name", ""),
            "name": node.get("name", ""),
            "type": node.get("type", ""),
            "typeVersion": node.get("typeVersion"),
            "position": [position[0], position[1]] if len(position) >= 2 else [0, 0],
            "parameters": node.get("parameters") or {},
            "credentials": [
                {"name": name, "type": name, "credentialId": str((ref or {}).get("id", ""))}
                for name, ref in (node.get("credentials") or {}).items()
            ],
            "disabled": bool(node.get("disabled")),
        }

    @staticmethod
    def _infer_trigger(nodes: list[dict]) -> dict | None:
        for node in nodes:
            node_type = (node.get("type") or "").lower()
            enabled = not node.get("disabled")
            name = node.get("name", "")
            node_id = name
            if "webhook" in node_type:
                path = (node.get("parameters") or {}).get("path", "")
                return {"type": "webhook", "nodeId": node_id, "name": name, "webhookPath": path, "schedule": None, "enabled": enabled}
            if "schedule" in node_type or "cron" in node_type:
                return {"type": "schedule", "nodeId": node_id, "name": name, "webhookPath": "", "schedule": None, "enabled": enabled}
            if "manualtrigger" in node_type:
                return {"type": "manual", "nodeId": node_id, "name": name, "webhookPath": "", "schedule": None, "enabled": enabled}
            if "chattrigger" in node_type:
                return {"type": "chat", "nodeId": node_id, "name": name, "webhookPath": "", "schedule": None, "enabled": enabled}
        return None

    def _audit(
        self, db: Session, action: str, actor: str, severity: str, description: str,
        *, resource_type: str = "system", resource_id: str = "", resource_name: str = "",
    ) -> None:
        db.add(
            N8nAuditEvent(
                event_id=public_id("n8naud"), action=action, actor=actor, severity=severity, description=description,
                resource_type=resource_type, resource_id=resource_id, resource_name=resource_name,
            )
        )
        db.commit()


n8n_workflow_service = N8nWorkflowService()
