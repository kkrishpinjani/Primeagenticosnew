"""OpenTelemetry tracing.

Opt-in via `OTEL_ENABLED`. When it is off — the default — nothing is imported
beyond this module's own guard, so the SDK costs nothing in a local run.

Two deliberate choices:

* **Failure is never fatal.** A missing collector, a bad endpoint or an absent
  package downgrades to a warning. Observability that can take the application
  down is worse than no observability.
* **Spans are exported, not stored twice.** The `TraceSpan` rows the runtime
  service already writes remain the source of truth for the in-app Trace
  Viewer; OTLP is for the outside world (Jaeger, Tempo, Grafana).
"""

import logging

from app.core.config import settings

log = logging.getLogger(__name__)

_configured = False


def setup_tracing() -> bool:
    """Wire tracing onto the Django app. Returns True when it is active.

    Called from `core.apps.CoreConfig.ready()`, so there is no app object to
    pass: DjangoInstrumentor patches the request handler globally rather than
    wrapping a specific ASGI application the way the FastAPI one did.
    """
    global _configured

    if not settings.OTEL_ENABLED:
        return False
    if _configured:
        # Instrumenting twice raises; a reload in dev would otherwise crash.
        return True

    try:
        from opentelemetry import trace
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import (
            OTLPSpanExporter,
        )
        from opentelemetry.instrumentation.django import DjangoInstrumentor
        from opentelemetry.sdk.resources import SERVICE_NAME, SERVICE_VERSION, Resource
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor
    except ImportError as exc:
        log.warning("OTEL_ENABLED is set but the SDK is not installed: %s", exc)
        return False

    try:
        resource = Resource.create(
            {
                SERVICE_NAME: settings.OTEL_SERVICE_NAME or settings.APP_NAME,
                SERVICE_VERSION: settings.APP_VERSION,
                "deployment.environment": settings.ENVIRONMENT,
            }
        )
        provider = TracerProvider(resource=resource)

        # Batching matters: a per-span HTTP call would add the collector's
        # latency to every request it is meant to be measuring.
        provider.add_span_processor(
            BatchSpanProcessor(
                OTLPSpanExporter(endpoint=f"{settings.OTEL_EXPORTER_OTLP_ENDPOINT}/v1/traces")
            )
        )
        trace.set_tracer_provider(provider)

        # Health and metrics are polled constantly and would swamp the trace
        # backend without adding anything.
        DjangoInstrumentor().instrument(excluded_urls="health,monitoring/metrics")

        _instrument_sqlalchemy()

        _configured = True
        log.info(
            "OpenTelemetry tracing enabled, exporting to %s",
            settings.OTEL_EXPORTER_OTLP_ENDPOINT,
        )
        return True

    except Exception as exc:  # noqa: BLE001 - never let telemetry break boot
        log.warning("Could not enable OpenTelemetry tracing: %s", exc)
        return False


def _instrument_sqlalchemy() -> None:
    """Add database spans. Optional — tracing still works without them."""
    try:
        from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor

        from app.db.session import engine

        SQLAlchemyInstrumentor().instrument(engine=engine)
    except Exception as exc:  # noqa: BLE001
        log.debug("SQLAlchemy instrumentation unavailable: %s", exc)


def get_tracer(name: str = "primeagenticos"):
    """
    A tracer that is safe to call whether or not tracing is configured.

    With no provider set, the API returns a no-op tracer, so callers can always
    `with tracer.start_as_current_span(...)` without guarding.
    """
    try:
        from opentelemetry import trace

        return trace.get_tracer(name)
    except ImportError:
        return _NoopTracer()


class _NoopSpan:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def set_attribute(self, *args, **kwargs):
        pass

    def record_exception(self, *args, **kwargs):
        pass


class _NoopTracer:
    """Stand-in used when the SDK is not installed at all."""

    def start_as_current_span(self, *args, **kwargs):
        return _NoopSpan()
