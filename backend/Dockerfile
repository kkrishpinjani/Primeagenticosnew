FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DJANGO_SETTINGS_MODULE=config.settings

WORKDIR /app

# Build tools are needed for a couple of wheels that have no manylinux build;
# dropped again in the same layer so they never reach the final image.
RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
# CrewAI and DSPy are each installed into their own interpreter
# (/app/.venv-crewai, /app/.venv-dspy), never the main environment — CrewAI's
# dependency tree silently upgrades starlette past the pin the service layer
# needs, and pip's dry run does not surface the conflict; DSPy is kept
# isolated on the same precedent even though it has not shown a concrete
# conflict, so the API's own dependency set never has to account for either
# framework's churn. app/services/crewai_engine.py and app/services/
# dspy_engine.py each look for exactly their own path and probe it with a
# real import, so the checks below are what make each engine report itself
# available rather than merely present. All installs run before
# build-essential is dropped, since wheels compile.
RUN pip install --no-cache-dir -r requirements.txt \
    && python -m venv .venv-crewai \
    && .venv-crewai/bin/pip install --no-cache-dir \
         crewai sqlalchemy httpx pypdf python-docx PyMySQL \
    && .venv-crewai/bin/python -c "import crewai; print('crewai', crewai.__version__)" \
    && python -m venv .venv-dspy \
    && .venv-dspy/bin/pip install --no-cache-dir \
         dspy optuna sqlalchemy httpx PyMySQL \
    && .venv-dspy/bin/python -c "import dspy; print('dspy', dspy.__version__)" \
    && apt-get purge -y --auto-remove build-essential

COPY . .

# The repo is edited on Windows, so the script can arrive with CRLF endings —
# /bin/sh would then fail on the shebang with a bare "not found".
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh

EXPOSE 8000

# start-period covers the seed: the first boot creates every table and loads the
# demo tenant before Daphne binds, which takes appreciably longer than a restart.
HEALTHCHECK --interval=30s --timeout=5s --start-period=180s --retries=5 \
    CMD curl -fsS http://127.0.0.1:8000/api/v1/health || exit 1

# The entrypoint prepares the schema, then execs Daphne — not runserver, because
# the event feed is a WebSocket and the server has to speak ASGI.
# `config.asgi:application` routes HTTP to Django and /api/v1/ws/events to the
# Channels consumer.
ENTRYPOINT ["./docker-entrypoint.sh"]
