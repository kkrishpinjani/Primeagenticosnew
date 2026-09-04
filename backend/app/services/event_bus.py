"""In-process event bus feeding the live monitor.

Deliberately not asyncio-native: the services that publish (workflow executor,
approval engine) run in FastAPI's sync threadpool, so pushing into an asyncio
queue from there would mean juggling `run_coroutine_threadsafe` on every call.
Instead events land in a `deque` — whose `append` is atomic under the GIL — and
each WebSocket connection polls for entries newer than the sequence number it
last sent. Simple, thread-safe, and enough for a console feed.

Redis pub/sub replaces this when the deployment goes multi-process; the
`publish()` signature is what callers depend on and would not change.
"""

import itertools
import logging
import threading
import uuid
from collections import deque
from datetime import UTC, datetime
from typing import Any, Literal

log = logging.getLogger(__name__)

EventLevel = Literal["info", "success", "warning", "error"]

MAX_BUFFERED = 500


class EventBus:
    def __init__(self) -> None:
        self._events: deque[dict] = deque(maxlen=MAX_BUFFERED)
        self._seq = itertools.count(1)
        self._lock = threading.Lock()

    def publish(
        self,
        message: str,
        *,
        channel: str = "system",
        level: EventLevel = "info",
        source: str = "platform",
        meta: dict[str, Any] | None = None,
    ) -> dict:
        event = {
            "seq": next(self._seq),
            "channel": channel,
            "level": level,
            "source": source,
            "message": message,
            "meta": meta or {},
            "at": datetime.now(UTC).isoformat(),
        }
        with self._lock:
            self._events.append(event)
        self._persist(event)
        return event

    @staticmethod
    def _persist(event: dict) -> None:
        """Mirror the event into `event_records` so it survives a restart.

        Publishing happens from the sync threadpool where no request session is
        in scope, so this opens its own. A logging failure must never propagate
        into the workflow or agent run that emitted the event.
        """
        # Imported here: the models package imports services during startup, so
        # a module-level import would be circular.
        from app.db.session import SessionLocal
        from app.models.workflow import EventRecord

        try:
            with SessionLocal() as db:
                db.add(
                    EventRecord(
                        event_id=f"ev_{uuid.uuid4().hex[:12]}",
                        channel=event["channel"],
                        level=event["level"],
                        source=event["source"],
                        message=event["message"],
                        meta=event["meta"],
                    )
                )
                db.commit()
        except Exception:  # noqa: BLE001 - telemetry must not break the caller
            log.warning("Failed to persist event to event_records", exc_info=True)

    def since(self, seq: int, limit: int = 100, channel: str | None = None) -> list[dict]:
        """Events with a sequence number greater than `seq`, oldest first.

        `channel` is an optional post-filter applied before truncating to
        `limit`, so a caller asking for one channel's events isn't starved by
        unrelated traffic filling the window. Every existing caller omits it
        and sees the unfiltered stream, unchanged.
        """
        with self._lock:
            snapshot = list(self._events)
        matching = [e for e in snapshot if e["seq"] > seq]
        if channel is not None:
            matching = [e for e in matching if e["channel"] == channel]
        return matching[-limit:]

    def latest_seq(self) -> int:
        with self._lock:
            return self._events[-1]["seq"] if self._events else 0

    def recent(self, limit: int = 60, channel: str | None = None) -> list[dict]:
        with self._lock:
            snapshot = list(self._events)
        if channel is not None:
            snapshot = [e for e in snapshot if e["channel"] == channel]
        return snapshot[-limit:]


event_bus = EventBus()
