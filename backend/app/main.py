"""PrimeAgenticOS API entrypoint."""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import api_router
from app.core.config import settings
from app.core.telemetry import setup_tracing
from app.db.seed import init_db

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s %(name)s  %(message)s",
)
log = logging.getLogger("primeagenticos")


@asynccontextmanager
async def lifespan(app: FastAPI):
    log.info("Starting %s v%s (%s)", settings.APP_NAME, settings.APP_VERSION, settings.ENVIRONMENT)
    if settings.SEED_ON_STARTUP:
        try:
            init_db()
            log.info("Database ready — demo login: %s", settings.DEMO_EMAIL)
        except Exception:
            # A demo must still boot if the DB is briefly unavailable.
            log.exception("Database init failed; API is up but persistence is degraded")
    yield
    log.info("Shutting down %s", settings.APP_NAME)


app = FastAPI(
    title=f"{settings.APP_NAME} API",
    version=settings.APP_VERSION,
    description="Control plane for creating, orchestrating, monitoring and governing AI agents.",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_PREFIX)

# Instrument after the routes are registered so span names carry the route
# template (/workflows/{workflow_id}) rather than each concrete path.
setup_tracing(app)


@app.get("/", tags=["Meta"], summary="Service banner")
def root() -> dict:
    return {
        "name": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "docs": "/docs",
        "api": settings.API_V1_PREFIX,
    }
