from django.apps import AppConfig


class CoreConfig(AppConfig):
    default_auto_field = "django.db.models.AutoField"
    name = "core"

    def ready(self) -> None:
        # Tracing is opt-in via OTEL_ENABLED and never fatal — see
        # app/core/telemetry.py. This is the Django equivalent of the call the
        # FastAPI lifespan used to make on startup.
        from app.core.telemetry import setup_tracing

        setup_tracing()
