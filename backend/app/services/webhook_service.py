"""Webhook administration and delivery (Sprint 7).

Outgoing webhooks make a real HTTP request. The body is signed with
HMAC-SHA256 over `<timestamp>.<body>` and sent as

    X-PrimeAgentic-Signature: t=<unix>,v1=<hex digest>

which is the scheme Stripe popularised: including the timestamp inside the
signed string is what stops a captured delivery being replayed later. Failures
are retried with exponential backoff up to the hook's `retryCount`, and every
attempt sequence is recorded as a `WebhookDelivery` — response code, body and
elapsed time — so "did it arrive" is answered from evidence rather than hope.

Incoming webhooks are served at

    POST /api/v1/integrations/webhooks/incoming/<slug>

That route is deliberately unauthenticated in the JWT sense — an upstream system
cannot hold a platform session — and is instead authenticated by the same HMAC
signature, compared in constant time. An unsigned or mis-signed request is
recorded as `Rejected` and answered 401; it never reaches the event bus.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import secrets
import time
from datetime import UTC, datetime, timedelta

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.integration import Webhook, WebhookDelivery
from app.services.event_bus import event_bus
from app.services.platform_service import record_audit

log = logging.getLogger(__name__)

SIGNATURE_HEADER = "X-PrimeAgentic-Signature"
EVENT_HEADER = "X-PrimeAgentic-Event"
DELIVERY_HEADER = "X-PrimeAgentic-Delivery"
# A signature older than this is refused even when it verifies, so a captured
# request cannot be replayed indefinitely.
SIGNATURE_TOLERANCE = timedelta(minutes=5)
# Response bodies are kept for the delivery log; a large one is truncated
# rather than stored whole.
MAX_STORED_BODY = 4000

# Platform events a hook can subscribe to. Offered to the UI as a checklist so
# the field is a choice rather than free text an operator can typo.
AVAILABLE_EVENTS: tuple[str, ...] = (
    "agent.run.completed",
    "agent.run.failed",
    "workflow.run.completed",
    "workflow.run.failed",
    "approval.requested",
    "approval.decided",
    "connector.sync.completed",
    "connector.sync.failed",
    "knowledge.document.ingested",
    "mcp.server.error",
    "security.event.raised",
    "integration.test",
)


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def sign(secret: str, body: str, timestamp: int) -> str:
    """The `t=…,v1=…` signature header value for a body."""
    digest = hmac.new(
        secret.encode("utf-8"), f"{timestamp}.{body}".encode("utf-8"), hashlib.sha256
    ).hexdigest()
    return f"t={timestamp},v1={digest}"


def _parse_signature(header: str) -> tuple[int | None, str]:
    timestamp: int | None = None
    digest = ""
    for part in (header or "").split(","):
        key, _, value = part.strip().partition("=")
        if key == "t":
            try:
                timestamp = int(value)
            except ValueError:
                timestamp = None
        elif key == "v1":
            digest = value
    return timestamp, digest


class WebhookService:
    # ---------------------------------------------------------------- CRUD
    def list(self, db: Session, direction: str | None = None) -> list[Webhook]:
        stmt = select(Webhook).order_by(Webhook.created_at.desc())
        if direction:
            stmt = stmt.where(Webhook.direction == direction)
        return list(db.scalars(stmt))

    def get(self, db: Session, webhook_id: str) -> Webhook:
        row = db.scalar(select(Webhook).where(Webhook.webhook_id == webhook_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Webhook '{webhook_id}' was not found.",
            )
        return row

    def by_slug(self, db: Session, slug: str) -> Webhook | None:
        return db.scalar(
            select(Webhook).where(Webhook.slug == slug, Webhook.direction == "Incoming")
        )

    def create(self, db: Session, payload, actor: str, public_base: str = "") -> Webhook:
        if not payload.name.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A webhook needs a name.",
            )

        row = Webhook(
            webhook_id=public_id("hook"),
            name=payload.name.strip(),
            description=payload.description,
            direction=payload.direction,
            active=payload.active,
            events=list(payload.events),
            headers=dict(payload.headers),
            retry_count=payload.retryCount,
            retry_backoff_seconds=payload.retryBackoffSeconds,
            timeout_seconds=payload.timeoutSeconds,
            connector_id=payload.connectorId,
            # Every hook gets a secret. An unsigned webhook is an open endpoint,
            # and making the secure path the default one is cheaper than making
            # it optional and hoping.
            secret=payload.secret or secrets.token_urlsafe(32),
            created_by=actor,
        )

        if payload.direction == "Incoming":
            row.slug = secrets.token_urlsafe(12)
            row.endpoint = self.incoming_url(row.slug, public_base)
        else:
            endpoint = (payload.endpoint or "").strip()
            if not endpoint.startswith(("http://", "https://")):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="An outgoing webhook needs an http(s) endpoint URL.",
                )
            row.endpoint = endpoint

        db.add(row)
        db.commit()
        db.refresh(row)

        record_audit(
            db,
            actor=actor,
            action="webhook.create",
            target=row.name,
            resource="webhook",
            resource_id=row.webhook_id,
            detail=f"{row.direction} webhook created",
        )
        return row

    def update(self, db: Session, webhook_id: str, payload, actor: str, public_base: str = "") -> Webhook:
        row = self.get(db, webhook_id)

        if payload.name.strip():
            row.name = payload.name.strip()
        row.description = payload.description
        row.active = payload.active
        row.events = list(payload.events)
        row.headers = dict(payload.headers)
        row.retry_count = payload.retryCount
        row.retry_backoff_seconds = payload.retryBackoffSeconds
        row.timeout_seconds = payload.timeoutSeconds
        row.connector_id = payload.connectorId

        # Direction changes rebuild the endpoint: an incoming hook's URL is
        # ours to publish, an outgoing hook's is the operator's to supply.
        if payload.direction != row.direction:
            row.direction = payload.direction
            if payload.direction == "Incoming":
                row.slug = row.slug or secrets.token_urlsafe(12)
                row.endpoint = self.incoming_url(row.slug, public_base)
            else:
                row.endpoint = (payload.endpoint or "").strip()
        elif payload.direction == "Outgoing" and payload.endpoint:
            row.endpoint = payload.endpoint.strip()

        if row.direction == "Outgoing" and not row.endpoint.startswith(("http://", "https://")):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="An outgoing webhook needs an http(s) endpoint URL.",
            )

        if payload.rotateSecret:
            row.secret = secrets.token_urlsafe(32)
        elif payload.secret:
            row.secret = payload.secret

        db.commit()
        db.refresh(row)

        record_audit(
            db,
            actor=actor,
            action="webhook.update",
            target=row.name,
            resource="webhook",
            resource_id=row.webhook_id,
            detail="Secret rotated" if payload.rotateSecret else "",
        )
        return row

    def delete(self, db: Session, webhook_id: str, actor: str) -> None:
        row = self.get(db, webhook_id)
        name = row.name
        for delivery in db.scalars(
            select(WebhookDelivery).where(WebhookDelivery.webhook_id == webhook_id)
        ):
            db.delete(delivery)
        db.delete(row)
        db.commit()
        record_audit(
            db,
            actor=actor,
            action="webhook.delete",
            target=name,
            resource="webhook",
            resource_id=webhook_id,
        )

    def reveal_secret(self, db: Session, webhook_id: str, actor: str) -> str:
        """Return the shared secret once, on an explicit and audited request.

        The list endpoint only ever reports whether a secret exists. Showing it
        has to be a deliberate act that leaves a trail, because the secret is
        what authenticates every delivery in both directions.
        """
        row = self.get(db, webhook_id)
        record_audit(
            db,
            actor=actor,
            action="webhook.secret.reveal",
            target=row.name,
            resource="webhook",
            resource_id=webhook_id,
            outcome="success",
            detail="Shared secret displayed",
        )
        return row.secret

    @staticmethod
    def incoming_url(slug: str, public_base: str = "") -> str:
        base = (public_base or "").rstrip("/")
        return f"{base}/api/v1/integrations/webhooks/incoming/{slug}"

    # ------------------------------------------------------------ delivery
    def deliver(
        self,
        db: Session,
        webhook_id: str,
        event: str,
        payload: dict,
        actor: str = "system",
    ) -> WebhookDelivery:
        """POST a signed payload, retrying with backoff. Records the outcome."""
        row = self.get(db, webhook_id)

        if row.direction != "Outgoing":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"'{row.name}' is an incoming webhook. Send a request to its "
                    "endpoint to exercise it instead."
                ),
            )
        if not row.active:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"'{row.name}' is inactive. Enable it before sending.",
            )

        delivery_id = public_id("dlv")
        body = json.dumps(
            {
                "id": delivery_id,
                "event": event,
                "createdAt": _now().isoformat(),
                "data": payload,
            },
            separators=(",", ":"),
        )
        timestamp = int(time.time())
        headers = {
            "Content-Type": "application/json",
            EVENT_HEADER: event,
            DELIVERY_HEADER: delivery_id,
            SIGNATURE_HEADER: sign(row.secret, body, timestamp),
            **(row.headers or {}),
        }

        attempts = 0
        status_code: int | None = None
        response_body = ""
        error: str | None = None
        started = time.perf_counter()

        while attempts <= row.retry_count:
            attempts += 1
            try:
                with httpx.Client(timeout=row.timeout_seconds) as client:
                    response = client.post(row.endpoint, content=body, headers=headers)
                status_code = response.status_code
                response_body = response.text[:MAX_STORED_BODY]
                if status_code < 400:
                    error = None
                    break
                error = f"Endpoint returned {status_code}"
            except httpx.HTTPError as exc:
                status_code = None
                error = f"{type(exc).__name__}: {exc}"

            if attempts > row.retry_count:
                break
            # Exponential backoff, bounded so a long retry chain cannot hold the
            # request open indefinitely.
            time.sleep(min(row.retry_backoff_seconds * (2 ** (attempts - 1)), 8))

        elapsed = max(int((time.perf_counter() - started) * 1000), 1)
        succeeded = error is None and status_code is not None and status_code < 400

        record = WebhookDelivery(
            delivery_id=delivery_id,
            webhook_id=row.webhook_id,
            event=event,
            direction="Outgoing",
            status="Succeeded" if succeeded else "Failed",
            status_code=status_code,
            attempts=attempts,
            duration_ms=elapsed,
            request_body=body[:MAX_STORED_BODY],
            response_body=response_body,
            error=error,
        )
        db.add(record)

        row.last_triggered_at = _now()
        if succeeded:
            row.success_count += 1
        else:
            row.failure_count += 1
        db.commit()
        db.refresh(record)

        event_bus.publish(
            f"Webhook '{row.name}' {'delivered' if succeeded else 'failed'} "
            f"({attempts} attempt{'s' if attempts != 1 else ''})",
            channel="platform",
            level="success" if succeeded else "error",
            source="integrations",
            meta={"webhookId": row.webhook_id, "deliveryId": delivery_id},
        )
        if not succeeded:
            log.warning("Webhook %s failed after %d attempts: %s", row.name, attempts, error)
        return record

    def test(self, db: Session, webhook_id: str, event: str, payload: dict, actor: str):
        """Exercise a webhook end to end.

        For an outgoing hook this is a real delivery to the configured endpoint.
        For an incoming one there is nothing to call — the platform is the
        receiver — so it returns the URL and the signing recipe the sender needs.
        """
        row = self.get(db, webhook_id)

        if row.direction == "Incoming":
            timestamp = int(time.time())
            sample = json.dumps({"event": event, "data": payload}, separators=(",", ":"))
            record_audit(
                db,
                actor=actor,
                action="webhook.test",
                target=row.name,
                resource="webhook",
                resource_id=webhook_id,
                detail="Returned the signing recipe for an incoming hook",
            )
            return {
                "webhookId": row.webhook_id,
                "direction": "Incoming",
                "delivered": False,
                "endpoint": row.endpoint,
                "message": (
                    "This webhook receives. POST to the endpoint above with a "
                    f"'{SIGNATURE_HEADER}' header to exercise it."
                ),
                "signatureHeader": SIGNATURE_HEADER,
                "sampleBody": sample,
                "sampleSignature": sign(row.secret, sample, timestamp),
            }

        record = self.deliver(db, webhook_id, event, payload, actor)
        record_audit(
            db,
            actor=actor,
            action="webhook.test",
            target=row.name,
            resource="webhook",
            resource_id=webhook_id,
            outcome="success" if record.status == "Succeeded" else "failed",
            detail=f"HTTP {record.status_code} after {record.attempts} attempt(s)",
        )
        return {
            "webhookId": row.webhook_id,
            "direction": "Outgoing",
            "delivered": record.status == "Succeeded",
            "statusCode": record.status_code,
            "attempts": record.attempts,
            "durationMs": record.duration_ms,
            "error": record.error,
            "deliveryId": record.delivery_id,
        }

    def receive(self, db: Session, slug: str, raw_body: bytes, signature: str) -> dict:
        """Verify and record an inbound delivery, then publish it to the bus."""
        row = self.by_slug(db, slug)
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No incoming webhook is registered at that address.",
            )

        body = raw_body.decode("utf-8", errors="replace")[:MAX_STORED_BODY]
        timestamp, digest = _parse_signature(signature)

        def reject(reason: str) -> None:
            db.add(
                WebhookDelivery(
                    delivery_id=public_id("dlv"),
                    webhook_id=row.webhook_id,
                    event="incoming",
                    direction="Incoming",
                    status="Rejected",
                    status_code=401,
                    request_body=body,
                    error=reason,
                )
            )
            row.failure_count += 1
            db.commit()
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=reason)

        if not row.active:
            reject("This webhook is inactive.")
        if timestamp is None or not digest:
            reject(f"Missing or malformed {SIGNATURE_HEADER} header.")

        age = abs(time.time() - timestamp)
        if age > SIGNATURE_TOLERANCE.total_seconds():
            reject("Signature timestamp is outside the accepted window.")

        expected = hmac.new(
            row.secret.encode("utf-8"), f"{timestamp}.{body}".encode("utf-8"), hashlib.sha256
        ).hexdigest()
        # Constant time: a fast-failing comparison leaks the digest one byte at
        # a time to anyone willing to measure.
        if not hmac.compare_digest(expected, digest):
            reject("Signature did not verify.")

        try:
            parsed = json.loads(body) if body else {}
        except ValueError:
            parsed = {"raw": body}
        event = (parsed.get("event") if isinstance(parsed, dict) else None) or "incoming"

        if row.events and event not in row.events:
            db.add(
                WebhookDelivery(
                    delivery_id=public_id("dlv"),
                    webhook_id=row.webhook_id,
                    event=event,
                    direction="Incoming",
                    status="Rejected",
                    status_code=202,
                    request_body=body,
                    error=f"'{event}' is not in this webhook's subscription list.",
                )
            )
            db.commit()
            return {"received": True, "processed": False, "reason": "event not subscribed"}

        delivery_id = public_id("dlv")
        db.add(
            WebhookDelivery(
                delivery_id=delivery_id,
                webhook_id=row.webhook_id,
                event=event,
                direction="Incoming",
                status="Succeeded",
                status_code=200,
                request_body=body,
            )
        )
        row.last_triggered_at = _now()
        row.success_count += 1
        db.commit()

        event_bus.publish(
            f"Incoming webhook '{row.name}' received '{event}'",
            channel="platform",
            level="info",
            source="integrations",
            meta={"webhookId": row.webhook_id, "deliveryId": delivery_id, "event": event},
        )
        return {"received": True, "processed": True, "deliveryId": delivery_id}

    # ------------------------------------------------------------ dispatch
    def dispatch(self, db: Session, event: str, payload: dict) -> int:
        """Fan an internal platform event out to every subscribed outgoing hook.

        Returns how many were delivered successfully. Used by the platform when
        an event fires; a failing subscriber never propagates into the caller.
        """
        delivered = 0
        for row in self.list(db, direction="Outgoing"):
            if not row.active:
                continue
            if row.events and event not in row.events:
                continue
            try:
                record = self.deliver(db, row.webhook_id, event, payload)
                delivered += int(record.status == "Succeeded")
            except HTTPException:
                log.warning("Skipped webhook %s for %s", row.webhook_id, event)
        return delivered

    # ----------------------------------------------------------- histories
    def deliveries(
        self, db: Session, webhook_id: str | None = None, limit: int = 200
    ) -> list[WebhookDelivery]:
        stmt = select(WebhookDelivery).order_by(WebhookDelivery.created_at.desc()).limit(limit)
        if webhook_id:
            stmt = stmt.where(WebhookDelivery.webhook_id == webhook_id)
        return list(db.scalars(stmt))

    def failure_stats(self, db: Session, window_hours: int = 24) -> dict:
        since = _now() - timedelta(hours=window_hours)
        rows = list(
            db.scalars(select(WebhookDelivery).where(WebhookDelivery.created_at >= since))
        )
        failures = [r for r in rows if r.status != "Succeeded"]
        return {
            "deliveries": len(rows),
            "failures": len(failures),
            "failureRate": round(len(failures) / len(rows) * 100, 2) if rows else 0.0,
        }

    def to_out(self, row: Webhook) -> dict:
        return {
            "webhookId": row.webhook_id,
            "name": row.name,
            "direction": row.direction,
            "endpoint": row.endpoint,
            "active": row.active,
            "secretConfigured": bool(row.secret),
            "retryCount": row.retry_count,
            "lastTriggeredAt": row.last_triggered_at,
            "description": row.description,
            "events": row.events or [],
            "headers": row.headers or {},
            "retryBackoffSeconds": row.retry_backoff_seconds,
            "timeoutSeconds": row.timeout_seconds,
            "successCount": row.success_count,
            "failureCount": row.failure_count,
            "connectorId": row.connector_id,
            "createdAt": row.created_at,
        }


webhook_service = WebhookService()
