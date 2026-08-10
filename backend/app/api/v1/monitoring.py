"""Monitoring: snapshot REST endpoint plus the live WebSocket feed."""

import asyncio
import json
import logging
from datetime import UTC, datetime, timedelta

import jwt
from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.core.deps import CurrentUser, DbSession
from app.core.security import decode_token
from app.db.session import SessionLocal
from app.services.event_bus import event_bus
from app.services.metrics import metrics_sampler

log = logging.getLogger(__name__)
router = APIRouter(tags=["Monitoring"])

# How often the socket pushes a metrics tick.
TICK_SECONDS = 2.0


def _seed_history(db) -> list[dict]:
    """A short synthetic backlog so the charts are not empty on first paint."""
    now = datetime.now(UTC)
    history = []
    for i in range(29, -1, -1):
        sample = metrics_sampler.sample(db)
        sample["at"] = (now - timedelta(seconds=i * 2)).isoformat()
        history.append({"at": sample["at"], "cpu": sample["cpu"], "memory": sample["memory"]})
    return history


@router.get("/monitoring/snapshot", summary="Current metrics, recent events and history")
def snapshot(db: DbSession, user: CurrentUser) -> dict:
    return {
        "metrics": metrics_sampler.sample(db),
        "events": event_bus.recent(60),
        "history": _seed_history(db),
    }


@router.get("/monitoring/events", summary="Recent events (polling fallback)")
def events(
    db: DbSession,
    user: CurrentUser,
    since: int = Query(default=0, ge=0),
) -> dict:
    return {"events": event_bus.since(since), "latestSeq": event_bus.latest_seq()}


@router.websocket("/ws/events")
async def event_socket(websocket: WebSocket, token: str = Query(default="")):
    """
    Live metrics + event feed.

    The token arrives as a query parameter because the browser WebSocket API
    cannot set an Authorization header. It is validated the same way as any
    REST call before the socket is accepted.
    """
    try:
        decode_token(token, expected_type="access")
    except jwt.PyJWTError:
        # 1008 = policy violation.
        await websocket.close(code=1008, reason="Invalid or expired token")
        return

    await websocket.accept()
    # Start from the current tail so a new client is not flooded with backlog.
    cursor = event_bus.latest_seq()

    try:
        while True:
            # Each tick opens its own short-lived session; holding one open for
            # the life of the socket would pin a pooled connection for hours.
            with SessionLocal() as db:
                payload = {
                    "type": "tick",
                    "metrics": metrics_sampler.sample(db),
                }
            await websocket.send_text(json.dumps(payload))

            new_events = event_bus.since(cursor)
            if new_events:
                cursor = new_events[-1]["seq"]
                await websocket.send_text(
                    json.dumps({"type": "events", "events": new_events})
                )

            await asyncio.sleep(TICK_SECONDS)

    except WebSocketDisconnect:
        pass
    except Exception:
        log.exception("Event socket closed unexpectedly")
        try:
            await websocket.close()
        except RuntimeError:
            pass
