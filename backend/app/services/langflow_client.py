"""Langflow client.

Langflow is a separate service, so this is a real HTTP client against its API.
Unconfigured, it says exactly what it needs instead of pretending a flow ran.
"""

import logging
from typing import Any

import httpx

from app.core.config import settings

log = logging.getLogger(__name__)

TIMEOUT = 120  # a Langflow flow can chain several model calls


class LangflowClient:
    name = "langflow"

    @property
    def configured(self) -> bool:
        return bool(settings.LANGFLOW_BASE_URL)

    @property
    def _base(self) -> str:
        return settings.LANGFLOW_BASE_URL.rstrip("/")

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if settings.LANGFLOW_API_KEY:
            headers["x-api-key"] = settings.LANGFLOW_API_KEY
        return headers

    def status(self) -> dict:
        if not self.configured:
            return {
                "name": self.name,
                "configured": False,
                "detail": (
                    "Set LANGFLOW_BASE_URL (and LANGFLOW_API_KEY if auth is on) in "
                    "backend/.env. Run Langflow with: "
                    "docker run -p 7860:7860 langflowai/langflow:latest"
                ),
            }
        try:
            with httpx.Client(timeout=8) as client:
                response = client.get(f"{self._base}/health", headers=self._headers())
            return {
                "name": self.name,
                "configured": True,
                "reachable": response.status_code < 500,
                "baseUrl": self._base,
                "detail": f"Responded {response.status_code}",
            }
        except httpx.HTTPError as exc:
            return {
                "name": self.name,
                "configured": True,
                "reachable": False,
                "baseUrl": self._base,
                "detail": f"Unreachable: {exc}",
            }

    def list_flows(self) -> list[dict]:
        if not self.configured:
            return []
        try:
            with httpx.Client(timeout=20) as client:
                response = client.get(
                    f"{self._base}/api/v1/flows/", headers=self._headers()
                )
                response.raise_for_status()
                payload = response.json()
        except httpx.HTTPError as exc:
            log.warning("Could not list Langflow flows: %s", exc)
            return []

        flows = payload if isinstance(payload, list) else payload.get("flows", [])
        return [
            {
                "id": f.get("id"),
                "name": f.get("name"),
                "description": f.get("description") or "",
                "updatedAt": f.get("updated_at"),
            }
            for f in flows
        ]

    def run_flow(self, flow_id: str, message: str) -> dict:
        if not self.configured:
            return {
                "success": False,
                "detail": "Langflow is not configured. Set LANGFLOW_BASE_URL in backend/.env.",
            }

        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                response = client.post(
                    f"{self._base}/api/v1/run/{flow_id}",
                    headers=self._headers(),
                    params={"stream": "false"},
                    json={
                        "input_value": message,
                        "input_type": "chat",
                        "output_type": "chat",
                    },
                )
        except httpx.HTTPError as exc:
            return {"success": False, "detail": f"Langflow call failed: {exc}"}

        ok = response.status_code < 400
        try:
            body: Any = response.json()
        except ValueError:
            body = response.text[:800]

        # Langflow nests the answer several levels deep; surface it if present.
        answer = ""
        try:
            outputs = body.get("outputs", []) if isinstance(body, dict) else []
            if outputs:
                inner = outputs[0].get("outputs", [])
                if inner:
                    answer = (
                        inner[0].get("results", {}).get("message", {}).get("text", "")
                        or inner[0].get("outputs", {}).get("message", {}).get("message", "")
                    )
        except Exception:  # noqa: BLE001 - shape varies by version
            answer = ""

        return {
            "success": ok,
            "status": response.status_code,
            "detail": f"Langflow flow '{flow_id}' responded {response.status_code}"
            + (f": {answer[:160]}" if answer else ""),
            "answer": answer,
            "raw": body,
        }


langflow_client = LangflowClient()
