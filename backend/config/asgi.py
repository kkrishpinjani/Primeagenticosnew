"""ASGI entrypoint.

HTTP goes through Django; `/api/v1/ws/events` is handed to the Channels
consumer. The path matches what the frontend's NEXT_PUBLIC_WS_BASE_URL already
points at.
"""

import os

from channels.routing import ProtocolTypeRouter, URLRouter
from django.core.asgi import get_asgi_application
from django.urls import path

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

# Must be built before importing the consumer, so the app registry is ready.
django_asgi_app = get_asgi_application()

from core.consumers import EventConsumer  # noqa: E402

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        "websocket": URLRouter([path("api/v1/ws/events", EventConsumer.as_asgi())]),
    }
)
