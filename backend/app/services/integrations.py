"""Real n8n and Dify clients.

Both make genuine HTTP calls when configured. When they are not configured they
say so — with the exact environment variable required — instead of recording a
fabricated success. A workflow step that claims to have triggered n8n when it
did nothing is worse than a step that reports it is unwired.
"""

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


n8n_client = N8nClient()
dify_client = DifyClient()
