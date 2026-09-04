"""Real n8n and Dify clients.

Both make genuine HTTP calls when configured. When they are not configured they
say so — with the exact environment variable required — instead of recording a
fabricated success. A workflow step that claims to have triggered n8n when it
did nothing is worse than a step that reports it is unwired.
"""

import json
import logging
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import settings

log = logging.getLogger(__name__)

TIMEOUT = 30


@dataclass
class IntegrationResult:
    success: bool
    detail: str
    payload: Any = None
    status_code: int | None = None


class N8nClient:
    """Triggers n8n workflows over their webhook endpoints."""

    name = "n8n"

    @property
    def configured(self) -> bool:
        return bool(settings.N8N_BASE_URL)

    def status(self) -> dict:
        if not self.configured:
            return {
                "name": self.name,
                "configured": False,
                "detail": "Set N8N_BASE_URL (and N8N_API_KEY if your instance requires it).",
            }
        base = settings.N8N_BASE_URL.rstrip("/")
        try:
            with httpx.Client(timeout=8) as client:
                response = client.get(f"{base}/healthz")
            reachable = response.status_code < 500
            return {
                "name": self.name,
                "configured": True,
                "reachable": reachable,
                "baseUrl": base,
                "detail": f"Responded {response.status_code}",
            }
        except httpx.HTTPError as exc:
            return {
                "name": self.name,
                "configured": True,
                "reachable": False,
                "baseUrl": base,
                "detail": f"Unreachable: {exc}",
            }

    def trigger(self, workflow: str, payload: dict) -> IntegrationResult:
        if not self.configured:
            return IntegrationResult(
                False,
                "n8n is not configured. Set N8N_BASE_URL in backend/.env to enable this node.",
            )

        base = settings.N8N_BASE_URL.rstrip("/")
        url = f"{base}/webhook/{workflow.lstrip('/')}"
        headers = {}
        if settings.N8N_API_KEY:
            headers["X-N8N-API-KEY"] = settings.N8N_API_KEY

        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(url, json=payload, headers=headers)
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"n8n call failed: {exc}")

        ok = response.status_code < 400
        try:
            body = response.json()
        except ValueError:
            body = response.text[:500]

        return IntegrationResult(
            ok,
            f"n8n '{workflow}' responded {response.status_code}",
            payload=body,
            status_code=response.status_code,
        )

    # ------------------------------------------------------------------
    # Sprint 21 — Embedded n8n Workflow Automation Studio.
    #
    # Everything below calls n8n's real REST API (`/api/v1/*`, authenticated
    # with the `X-N8N-API-KEY` management key) to list/manage workflows and
    # read execution history. `trigger()`/`status()` above are untouched —
    # the Workflow Studio "n8n" node and `IntegrationsView` still use the
    # single env-configured instance exactly as before, and the new governed
    # layer's `executeWorkflow` reuses `trigger()` rather than duplicating
    # it, since running a workflow really is the same webhook call either
    # way. n8n's public API deliberately has no "list credentials" or
    # "retry/cancel a run" endpoint (retry/cancel are editor-only, session-
    # authenticated features in n8n itself) — those methods attempt the
    # documented shape anyway and report honestly if n8n rejects them,
    # rather than fabricating a result.
    # ------------------------------------------------------------------

    @staticmethod
    def _headers(api_key: str) -> dict:
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["X-N8N-API-KEY"] = api_key
        return headers

    @staticmethod
    def _error_detail(response: httpx.Response) -> str:
        try:
            body = response.json()
        except ValueError:
            return response.text[:200] or "no further detail"
        if isinstance(body, dict):
            return str(body.get("message") or body.get("code") or body)[:200]
        return str(body)[:200]

    def probe(self, base_url: str, api_key: str) -> IntegrationResult:
        """Verify a base URL / API key pair actually reaches n8n's REST API."""
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=10) as client:
                response = client.get(f"{base}/api/v1/workflows", headers=self._headers(api_key), params={"limit": 1})
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not reach n8n: {exc}")
        if response.status_code >= 400:
            return IntegrationResult(
                False,
                f"n8n rejected the request ({response.status_code}): {self._error_detail(response)}",
                status_code=response.status_code,
            )
        try:
            body = response.json()
        except ValueError:
            body = {}
        return IntegrationResult(True, "Connected", payload=body, status_code=response.status_code)

    def list_workflows(self, *, base_url: str, api_key: str, limit: int = 250, active: bool | None = None) -> IntegrationResult:
        base = base_url.rstrip("/")
        params: dict = {"limit": limit}
        if active is not None:
            params["active"] = str(active).lower()
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.get(f"{base}/api/v1/workflows", headers=self._headers(api_key), params=params)
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not list n8n workflows: {exc}")
        return self._json_result(response, "list workflows")

    def get_workflow(self, *, base_url: str, api_key: str, workflow_id: str) -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.get(f"{base}/api/v1/workflows/{workflow_id}", headers=self._headers(api_key))
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not fetch n8n workflow '{workflow_id}': {exc}")
        return self._json_result(response, f"fetch workflow '{workflow_id}'")

    def create_workflow(self, *, base_url: str, api_key: str, payload: dict) -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(f"{base}/api/v1/workflows", headers=self._headers(api_key), json=payload)
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not create the n8n workflow: {exc}")
        return self._json_result(response, "create workflow")

    def update_workflow(self, *, base_url: str, api_key: str, workflow_id: str, payload: dict) -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.put(f"{base}/api/v1/workflows/{workflow_id}", headers=self._headers(api_key), json=payload)
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not update n8n workflow '{workflow_id}': {exc}")
        return self._json_result(response, f"update workflow '{workflow_id}'")

    def delete_workflow(self, *, base_url: str, api_key: str, workflow_id: str) -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.delete(f"{base}/api/v1/workflows/{workflow_id}", headers=self._headers(api_key))
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not delete n8n workflow '{workflow_id}': {exc}")
        return self._json_result(response, f"delete workflow '{workflow_id}'")

    def activate_workflow(self, *, base_url: str, api_key: str, workflow_id: str) -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(f"{base}/api/v1/workflows/{workflow_id}/activate", headers=self._headers(api_key))
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not activate n8n workflow '{workflow_id}': {exc}")
        return self._json_result(response, f"activate workflow '{workflow_id}'")

    def deactivate_workflow(self, *, base_url: str, api_key: str, workflow_id: str) -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(f"{base}/api/v1/workflows/{workflow_id}/deactivate", headers=self._headers(api_key))
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not deactivate n8n workflow '{workflow_id}': {exc}")
        return self._json_result(response, f"deactivate workflow '{workflow_id}'")

    def list_executions(
        self, *, base_url: str, api_key: str, limit: int = 100, workflow_id: str = "", status: str = ""
    ) -> IntegrationResult:
        base = base_url.rstrip("/")
        params: dict = {"limit": limit, "includeData": "false"}
        if workflow_id:
            params["workflowId"] = workflow_id
        if status:
            params["status"] = status
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.get(f"{base}/api/v1/executions", headers=self._headers(api_key), params=params)
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not list n8n executions: {exc}")
        return self._json_result(response, "list executions")

    def get_execution(self, *, base_url: str, api_key: str, execution_id: str) -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.get(
                    f"{base}/api/v1/executions/{execution_id}", headers=self._headers(api_key), params={"includeData": "true"}
                )
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not fetch n8n execution '{execution_id}': {exc}")
        return self._json_result(response, f"fetch execution '{execution_id}'")

    def retry_execution(self, *, base_url: str, api_key: str, execution_id: str) -> IntegrationResult:
        """n8n's public API has no documented retry endpoint (retry is an
        editor-only action) — this is attempted anyway, and a 404/405 is
        reported as exactly that rather than a fabricated success."""
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(f"{base}/api/v1/executions/{execution_id}/retry", headers=self._headers(api_key))
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not retry n8n execution '{execution_id}': {exc}")
        if response.status_code in (404, 405):
            return IntegrationResult(
                False,
                "This n8n instance does not expose execution retry through its public API. Retry it from the n8n console instead.",
                status_code=response.status_code,
            )
        return self._json_result(response, f"retry execution '{execution_id}'")

    def cancel_execution(self, *, base_url: str, api_key: str, execution_id: str) -> IntegrationResult:
        """Same honesty caveat as `retry_execution` — n8n's public API has no
        documented "stop a running execution" endpoint."""
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(f"{base}/api/v1/executions/{execution_id}/stop", headers=self._headers(api_key))
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not cancel n8n execution '{execution_id}': {exc}")
        if response.status_code in (404, 405):
            return IntegrationResult(
                False,
                "This n8n instance does not expose execution cancellation through its public API. Cancel it from the n8n console instead.",
                status_code=response.status_code,
            )
        return self._json_result(response, f"cancel execution '{execution_id}'")

    def _json_result(self, response: httpx.Response, action: str) -> IntegrationResult:
        ok = response.status_code < 400
        try:
            body = response.json()
        except ValueError:
            body = {"raw": response.text[:2000]}
        detail = f"Responded {response.status_code}" if ok else f"n8n rejected the request to {action} ({response.status_code}): {self._error_detail(response)}"
        return IntegrationResult(ok, detail, payload=body, status_code=response.status_code)


class DifyClient:
    """Invokes Dify applications through their completion/chat API."""

    name = "dify"

    @property
    def configured(self) -> bool:
        return bool(settings.DIFY_BASE_URL and settings.DIFY_API_KEY)

    def status(self) -> dict:
        if not self.configured:
            return {
                "name": self.name,
                "configured": False,
                "detail": "Set DIFY_BASE_URL and DIFY_API_KEY in backend/.env.",
            }
        base = settings.DIFY_BASE_URL.rstrip("/")
        try:
            with httpx.Client(timeout=8) as client:
                response = client.get(
                    f"{base}/parameters",
                    headers={"Authorization": f"Bearer {settings.DIFY_API_KEY}"},
                )
            return {
                "name": self.name,
                "configured": True,
                "reachable": response.status_code < 500,
                "baseUrl": base,
                "detail": f"Responded {response.status_code}",
            }
        except httpx.HTTPError as exc:
            return {
                "name": self.name,
                "configured": True,
                "reachable": False,
                "baseUrl": base,
                "detail": f"Unreachable: {exc}",
            }

    def run(self, app_name: str, inputs: dict, query: str = "") -> IntegrationResult:
        if not self.configured:
            return IntegrationResult(
                False,
                "Dify is not configured. Set DIFY_BASE_URL and DIFY_API_KEY "
                "in backend/.env to enable this node.",
            )

        base = settings.DIFY_BASE_URL.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(
                    f"{base}/completion-messages",
                    headers={
                        "Authorization": f"Bearer {settings.DIFY_API_KEY}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "inputs": inputs or {"query": query},
                        "response_mode": "blocking",
                        "user": "primeagenticos",
                    },
                )
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Dify call failed: {exc}")

        ok = response.status_code < 400
        try:
            body = response.json()
        except ValueError:
            body = response.text[:500]

        answer = ""
        if isinstance(body, dict):
            answer = body.get("answer") or ""

        return IntegrationResult(
            ok,
            f"Dify '{app_name}' responded {response.status_code}"
            + (f": {answer[:120]}" if answer else ""),
            payload=body,
            status_code=response.status_code,
        )

    # ------------------------------------------------------------------
    # Sprint 20 — Embedded Dify AI Application Studio.
    #
    # Everything below calls Dify's real, documented Service/Knowledge API
    # with a *per-application* base URL and API key (each Dify app or
    # dataset has its own key — there is no "list all apps" call in the
    # public API, which is why the platform keeps its own registry of
    # connections in `dify_app_service` rather than mirroring Dify's
    # workspace). `run()`/`status()` above are untouched — the Workflow
    # Studio "dify" node and `IntegrationsView` still use the single
    # env-configured instance exactly as before.
    # ------------------------------------------------------------------

    @staticmethod
    def _headers(api_key: str) -> dict:
        return {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}

    @staticmethod
    def _error_detail(response: httpx.Response) -> str:
        """Dify's Service API returns `{"code": ..., "message": ...}` on
        errors — surface that instead of just the status code, so 'the API
        key doesn't have dataset scope' reads differently from 'app is
        archived' instead of both saying 'check the base URL and API key.'"""
        try:
            body = response.json()
        except ValueError:
            return response.text[:200] or "no further detail"
        if isinstance(body, dict):
            return str(body.get("message") or body.get("code") or body)[:200]
        return str(body)[:200]

    def probe(self, base_url: str, api_key: str) -> IntegrationResult:
        """Verify a base URL / API key pair actually reaches a Dify app."""
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=10) as client:
                response = client.get(f"{base}/parameters", headers=self._headers(api_key))
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not reach Dify: {exc}")

        if response.status_code >= 400:
            return IntegrationResult(
                False,
                f"Dify rejected the request ({response.status_code}): {self._error_detail(response)}",
                status_code=response.status_code,
            )
        try:
            body = response.json()
        except ValueError:
            body = {}
        return IntegrationResult(True, "Connected", payload=body, status_code=response.status_code)

    def meta(self, base_url: str, api_key: str) -> dict | None:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=10) as client:
                response = client.get(f"{base}/meta", headers=self._headers(api_key))
            return response.json() if response.status_code < 400 else None
        except (httpx.HTTPError, ValueError):
            return None

    def invoke(
        self,
        *,
        base_url: str,
        api_key: str,
        mode: str,
        inputs: dict | None = None,
        query: str = "",
        user: str = "primeagenticos",
        conversation_id: str | None = None,
    ) -> IntegrationResult:
        """Run a registered application through Dify's real chat / completion
        / workflow API, in blocking mode. `mode` is the app's `DifyAppMode`."""
        if not base_url or not api_key:
            return IntegrationResult(False, "This application has no base URL / API key configured.")

        base = base_url.rstrip("/")
        payload: dict[str, Any] = {"inputs": inputs or {}, "user": user}

        if mode == "completion":
            endpoint = f"{base}/completion-messages"
            payload["response_mode"] = "blocking"
        elif mode == "workflow":
            endpoint = f"{base}/workflows/run"
            payload["response_mode"] = "blocking"
        else:  # chat | agent | advanced-chat
            endpoint = f"{base}/chat-messages"
            payload["query"] = query
            payload["response_mode"] = "blocking"
            if conversation_id:
                payload["conversation_id"] = conversation_id

        try:
            # A Dify app backed by a local model (Ollama, self-hosted) can
            # take as long to answer as a native agent turn does — same
            # reasoning as LLM_TIMEOUT_SECONDS elsewhere: a slow real run is
            # not a mistake, but a 30s ceiling silently misreports one as
            # a broken connection while it is still generating.
            with httpx.Client(timeout=settings.LLM_TIMEOUT_SECONDS) as client:
                response = client.post(endpoint, headers=self._headers(api_key), json=payload)
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Dify call failed: {exc}")

        ok = response.status_code < 400
        try:
            body = response.json()
        except ValueError:
            body = {"raw": response.text[:2000]}

        detail = f"Dify rejected the request ({response.status_code}): {self._error_detail(response)}" if not ok else f"Responded {response.status_code}"
        return IntegrationResult(ok, detail, payload=body, status_code=response.status_code)

    def stop_workflow(self, *, base_url: str, api_key: str, task_id: str, user: str = "primeagenticos") -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(
                    f"{base}/workflows/tasks/{task_id}/stop",
                    headers=self._headers(api_key),
                    json={"user": user},
                )
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Dify stop call failed: {exc}")
        ok = response.status_code < 400
        detail = f"Responded {response.status_code}" if ok else f"Dify rejected the request ({response.status_code}): {self._error_detail(response)}"
        return IntegrationResult(ok, detail, status_code=response.status_code)

    # ---------------------------------------------------------- Knowledge

    def create_dataset(self, *, base_url: str, api_key: str, name: str, indexing_technique: str) -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(
                    f"{base}/datasets",
                    headers=self._headers(api_key),
                    json={"name": name, "indexing_technique": indexing_technique, "permission": "only_me"},
                )
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not create the Dify dataset: {exc}")
        ok = response.status_code < 400
        try:
            body = response.json()
        except ValueError:
            body = {"raw": response.text[:500]}
        detail = f"Responded {response.status_code}" if ok else f"Dify rejected the request ({response.status_code}): {self._error_detail(response)}"
        return IntegrationResult(ok, detail, payload=body, status_code=response.status_code)

    def delete_dataset(self, *, base_url: str, api_key: str, dataset_id: str) -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.delete(f"{base}/datasets/{dataset_id}", headers=self._headers(api_key))
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not delete the Dify dataset: {exc}")
        ok = response.status_code < 400
        detail = f"Responded {response.status_code}" if ok else f"Dify rejected the request ({response.status_code}): {self._error_detail(response)}"
        return IntegrationResult(ok, detail, status_code=response.status_code)

    def create_document_by_file(
        self, *, base_url: str, api_key: str, dataset_id: str, filename: str, content: bytes, indexing_technique: str
    ) -> IntegrationResult:
        base = base_url.rstrip("/")
        meta = json.dumps({"indexing_technique": indexing_technique, "process_rule": {"mode": "automatic"}})
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(
                    f"{base}/datasets/{dataset_id}/document/create-by-file",
                    headers={"Authorization": f"Bearer {api_key}"},
                    files={"file": (filename, content)},
                    data={"data": meta},
                )
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not upload the document to Dify: {exc}")
        ok = response.status_code < 400
        try:
            body = response.json()
        except ValueError:
            body = {"raw": response.text[:500]}
        detail = f"Responded {response.status_code}" if ok else f"Dify rejected the request ({response.status_code}): {self._error_detail(response)}"
        return IntegrationResult(ok, detail, payload=body, status_code=response.status_code)

    def delete_document(self, *, base_url: str, api_key: str, dataset_id: str, document_id: str) -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.delete(
                    f"{base}/datasets/{dataset_id}/documents/{document_id}", headers=self._headers(api_key)
                )
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Could not delete the document: {exc}")
        ok = response.status_code < 400
        detail = f"Responded {response.status_code}" if ok else f"Dify rejected the request ({response.status_code}): {self._error_detail(response)}"
        return IntegrationResult(ok, detail, status_code=response.status_code)

    def document_indexing_status(self, *, base_url: str, api_key: str, dataset_id: str, batch: str) -> dict | None:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=10) as client:
                response = client.get(
                    f"{base}/datasets/{dataset_id}/documents/{batch}/indexing-status", headers=self._headers(api_key)
                )
            return response.json() if response.status_code < 400 else None
        except (httpx.HTTPError, ValueError):
            return None

    def hit_testing(
        self,
        *,
        base_url: str,
        api_key: str,
        dataset_id: str,
        query: str,
        top_k: int,
        score_threshold: float,
        search_method: str,
    ) -> IntegrationResult:
        base = base_url.rstrip("/")
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(
                    f"{base}/datasets/{dataset_id}/hit-testing",
                    headers=self._headers(api_key),
                    json={
                        "query": query,
                        "retrieval_model": {
                            "search_method": search_method,
                            "reranking_enable": False,
                            "top_k": top_k,
                            "score_threshold_enabled": True,
                            "score_threshold": score_threshold,
                        },
                    },
                )
        except httpx.HTTPError as exc:
            return IntegrationResult(False, f"Retrieval test failed: {exc}")
        ok = response.status_code < 400
        try:
            body = response.json()
        except ValueError:
            body = {"raw": response.text[:500]}
        detail = f"Responded {response.status_code}" if ok else f"Dify rejected the request ({response.status_code}): {self._error_detail(response)}"
        return IntegrationResult(ok, detail, payload=body, status_code=response.status_code)


n8n_client = N8nClient()
dify_client = DifyClient()
