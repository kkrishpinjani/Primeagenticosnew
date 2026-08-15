#!/bin/sh
# Boot order matters and is not interchangeable:
#
#   1. SQLAlchemy owns the application schema (see core/db.py). `app.db.seed`
#      runs create_all + sync_schema and loads the demo tenant, so it has to go
#      before anything queries a table.
#   2. `manage.py migrate` then creates only Django's own contrib tables —
#      auth, admin, sessions, contenttypes. Every model in core/models.py is
#      managed=False, so this never touches the tables step 1 created.
#   3. Daphne, because the event feed is a WebSocket and needs ASGI.
set -e

echo "[entrypoint] waiting for database ..."
python - <<'PY'
import os, time, urllib.parse, socket
url = urllib.parse.urlparse(os.environ.get("DATABASE_URL", ""))
host, port = url.hostname or "mysql", url.port or 3306
for attempt in range(60):
    try:
        with socket.create_connection((host, port), timeout=2):
            print(f"[entrypoint] {host}:{port} is accepting connections")
            break
    except OSError:
        time.sleep(2)
else:
    raise SystemExit(f"[entrypoint] database {host}:{port} never came up")
PY

# Schema work always runs; the demo rows are optional. On a deployment carrying
# real data, re-seeding on every restart would keep resurrecting demo records
# the operator deleted, so SEED_ON_STARTUP=false restores the schema half only.
if [ "$(echo "${SEED_ON_STARTUP:-true}" | tr '[:upper:]' '[:lower:]')" = "true" ]; then
    # Idempotent by design, so it is safe on every boot: a seed that failed
    # part-way because a dependency was still starting completes itself next
    # time. Non-fatal — the knowledge seed needs the model server, and losing
    # the whole API because embeddings were unavailable is the worse failure.
    echo "[entrypoint] seeding schema and demo data ..."
    if python -m app.db.seed; then
        echo "[entrypoint] seed complete"
    else
        echo "[entrypoint] WARNING: seed did not finish; API will start but some" \
             "demo data may be missing. Re-run 'docker compose restart backend'" \
             "once dependencies are healthy." >&2
    fi
else
    echo "[entrypoint] SEED_ON_STARTUP=false — syncing schema, skipping demo data"
    python - <<'PY'
import app.models  # noqa: F401  - registers every model on Base.metadata
from app.db.session import Base, engine
from app.db.schema_sync import sync_schema

# create_all skips tables that already exist, and sync_schema adds columns a
# model gained since the database was built — together they bring a restored
# dump up to the current schema without touching a single row.
Base.metadata.create_all(bind=engine)
sync_schema(engine)
print("[entrypoint] schema synced")
PY
fi

echo "[entrypoint] applying Django contrib migrations ..."
python manage.py migrate --noinput

echo "[entrypoint] starting daphne on 0.0.0.0:8000"
exec daphne -b 0.0.0.0 -p 8000 config.asgi:application
