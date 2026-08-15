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
# CrewAI is installed into its own interpreter at /app/.venv-crewai, never the
# main environment: alongside the API's dependencies it silently upgrades
# starlette past the pin the service layer needs, and pip's dry run does not
# surface the conflict. app/services/crewai_engine.py looks for exactly this
# path and probes it with a real `import crewai`, so the import check below is
# what makes the engine report itself available rather than merely present.
# Both installs run before build-essential is dropped, since wheels compile.
RUN pip install --no-cache-dir -r requirements.txt \
    && python -m venv .venv-crewai \
    && .venv-crewai/bin/pip install --no-cache-dir \
         crewai sqlalchemy httpx pypdf python-docx PyMySQL \
    && .venv-crewai/bin/python -c "import crewai; print('crewai', crewai.__version__)" \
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
