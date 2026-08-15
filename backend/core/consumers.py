"""Live metrics + event feed over WebSocket.

Ported from the FastAPI `@router.websocket("/ws/events")` handler. The protocol
is unchanged — a `tick` frame every two seconds and an `events` frame whenever
the bus has moved — because the frontend's `useEventStream` hook parses exactly
these two shapes.
"""

import asyncio
import json
import logging

import jwt
from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer

from app.core.security import decode_token
from app.db.session import SessionLocal
from app.services.event_bus import event_bus
from app.services.metrics import metrics_sampler

log = logging.getLogger(__name__)

TICK_SECONDS = 2.0


@database_sync_to_async
def _sample() -> dict:
    # Each tick opens its own short-lived session; holding one open for the life
    # of the socket would pin a pooled connection for hours.
    with SessionLocal() as db:
        return metrics_sampler.sample(db)


class EventConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        # The token arrives as a query parameter because the browser WebSocket
        # API cannot set an Authorization header. It is validated the same way
        # as any REST call before the socket is accepted.
        token = ""
        for part in (self.scope.get("query_string") or b"").decode().split("&"):
            key, _, value = part.partition("=")
            if key == "token":
                token = value

        try:
            decode_token(token, expected_type="access")
        except jwt.PyJWTError:
            # 1008 = policy violation. Close without accepting.
            await self.close(code=1008)
            return

        await self.accept()
        # Start from the current tail so a new client is not flooded with backlog.
        self._cursor = event_bus.latest_seq()
        self._task = asyncio.create_task(self._pump())

    async def disconnect(self, code):
        task = getattr(self, "_task", None)
        if task:
            task.cancel()

    async def _pump(self):
        try:
            while True:
                await self.send(json.dumps({"type": "tick", "metrics": await _sample()}))

                new_events = event_bus.since(self._cursor)
                if new_events:
                    self._cursor = new_events[-1]["seq"]
                    await self.send(json.dumps({"type": "events", "events": new_events}))

                await asyncio.sleep(TICK_SECONDS)
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("Event socket closed unexpectedly")
            await self.close()

    async def receive(self, text_data=None, bytes_data=None):
        # The feed is push-only; the client never sends anything.
        pass
