#!/bin/sh
set -e

# Same value the build stage used (see Dockerfile) — read from the cached
# file rather than recomputed, so build-time and run-time can never disagree.
export PYTHON_SITE_PACKAGES="$(cat /app/.python-site-packages)"
export CREW_AI_PY_FILE="/app/src/app/api/graphql/crew_ai.py"

npx prisma migrate deploy

exec npm run start
