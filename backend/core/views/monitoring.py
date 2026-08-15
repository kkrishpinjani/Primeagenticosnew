"""Monitoring snapshot and Prometheus exposition.

Ported from `app/api/v1/monitoring.py`. The WebSocket half lives in
`core/consumers.py`, because Channels routes sockets separately from URLs.
"""

from datetime import UTC, datetime, timedelta

from django.http import HttpResponse
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from app.core.config import settings
from app.core.errors import HTTPException
from app.services.event_bus import event_bus
from app.services.metrics import metrics_sampler
from app.services.prometheus import render_metrics
from core.db import ServiceView, with_db


def _seed_history(db) -> list[dict]:
    """A short synthetic backlog so the charts are not empty on first paint."""
    now = datetime.now(UTC)
    history = []
    for i in range(29, -1, -1):
        sample = metrics_sampler.sample(db)
        sample["at"] = (now - timedelta(seconds=i * 2)).isoformat()
        history.append({"at": sample["at"], "cpu": sample["cpu"], "memory": sample["memory"]})
    return history


class SnapshotView(ServiceView):
    def get(self, request):
        return Response(
            {
                "metrics": metrics_sampler.sample(self.db),
                "events": event_bus.recent(60),
                "history": _seed_history(self.db),
            }
        )


class MonitoringEventsView(ServiceView):
    def get(self, request):
        try:
            since = max(0, int(request.query_params.get("since", 0)))
        except (TypeError, ValueError):
            since = 0
        return Response({"events": event_bus.since(since), "latestSeq": event_bus.latest_seq()})


@api_view(["GET"])
@permission_classes([AllowAny])
@with_db
def prometheus_metrics(request, db):
    """Scrape endpoint in Prometheus text format.

    A scraper cannot send an Authorization header, so this is guarded by a
    shared token in the query string instead. When `METRICS_TOKEN` is unset the
    endpoint is open — acceptable on a private network, and the setting exists
    precisely so it can be closed when it is not.
    """
    expected = settings.METRICS_TOKEN
    if expected and request.query_params.get("token", "") != expected:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid metrics token"
        )

    # Not DRF's Response: the body is Prometheus text, and the version marker in
    # the content type is what tells the scraper how to parse it.
    return HttpResponse(
        render_metrics(db),
        content_type="text/plain; version=0.0.4; charset=utf-8",
    )
