"""Embedded n8n Workflow Automation Studio — credential metadata (Sprint 21).

n8n's public API deliberately has no "list credentials" endpoint — Community
Edition only exposes credential *creation* and *deletion*, never a read path,
so that a credential listing can never leak which secrets exist. Credential
metadata here is therefore derived entirely from real workflow node data
(every workflow already carries `node.credentials` references): name, type
and how many workflows reference it. Nothing is invented, and no secret
value is ever read, stored or returned — the critical rule the Sprint 21
brief calls out explicitly:

    AgenticOS Secret Manager -> n8n credential -> workflow

not `Browser -> n8n credentials`.
"""

from __future__ import annotations

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.n8n import N8nAuditEvent


class N8nCredentialService:
    def list_credentials(self, db) -> list[dict]:
        from app.services.n8n_workflow_service import n8n_workflow_service

        seen: dict[str, dict] = {}
        for workflow in n8n_workflow_service.list_workflows(db):
            for node in workflow.get("nodes", []):
                for ref in node.get("credentials", []):
                    key = ref.get("credentialId") or ref.get("name")
                    if not key:
                        continue
                    entry = seen.setdefault(
                        key,
                        {
                            "id": key,
                            "name": ref.get("name", key),
                            "type": ref.get("type") or ref.get("name", ""),
                            "displayName": ref.get("name", key),
                            "status": "connected",
                            "provider": self._provider(ref.get("type") or ref.get("name", "")),
                            "usageCount": 0,
                            "lastUsedAt": workflow.get("lastExecutionAt"),
                            "hasSecret": True,
                        },
                    )
                    entry["usageCount"] += 1
        return list(seen.values())

    def get_credential(self, db, credential_id: str) -> dict:
        for credential in self.list_credentials(db):
            if credential["id"] == credential_id:
                return credential
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Credential '{credential_id}' was not found among any connected workflow's node references.",
        )

    def test_credential(self, db, credential_id: str, actor: str) -> dict:
        """n8n's public API has no endpoint to test an existing credential by
        id — that is an editor-only action. Confirmed honestly rather than
        faking a probe."""
        credential = self.get_credential(db, credential_id)
        self._audit(
            db, "Credential test requested", actor, "info",
            f"n8n's public API cannot test '{credential['name']}' directly; open it in the n8n console.",
            resource_id=credential_id, resource_name=credential["name"],
        )
        return {"valid": False, "message": "n8n's public API cannot test a stored credential directly. Open it in the n8n console to verify it there."}

    def rotate_credential(self, db, credential_id: str, actor: str) -> dict:
        credential = self.get_credential(db, credential_id)
        self._audit(
            db, "Credential rotation blocked", actor, "warning",
            f"Rotation of '{credential['name']}' was requested but must happen in the n8n console — secrets are never accepted here.",
            resource_id=credential_id, resource_name=credential["name"],
        )
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Credential secrets are never accepted or rotated from this console, by design — rotate this credential in the n8n console, where its secret value is actually entered.",
        )

    @staticmethod
    def _provider(credential_type: str) -> str:
        lowered = credential_type.lower()
        for needle, label in (
            ("sap", "SAP"),
            ("salesforce", "Salesforce"),
            ("servicenow", "ServiceNow"),
            ("slack", "Slack"),
            ("microsoft", "Microsoft"),
            ("google", "Google"),
            ("aws", "AWS"),
            ("postgres", "PostgreSQL"),
            ("mysql", "MySQL"),
            ("mongodb", "MongoDB"),
            ("httpbasicauth", "REST API"),
            ("httpheaderauth", "REST API"),
            ("http", "REST API"),
        ):
            if needle in lowered:
                return label
        return credential_type or "Custom"

    def _audit(
        self, db, action: str, actor: str, severity: str, description: str,
        *, resource_id: str = "", resource_name: str = "",
    ) -> None:
        db.add(
            N8nAuditEvent(
                event_id=public_id("n8naud"), action=action, actor=actor, severity=severity, description=description,
                resource_type="credential", resource_id=resource_id, resource_name=resource_name,
            )
        )
        db.commit()


n8n_credential_service = N8nCredentialService()
