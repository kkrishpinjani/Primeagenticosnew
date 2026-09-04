# CrewAI-UI (github.com/amazingnerd/CrewAI-UI) ships no Dockerfile upstream —
# this one is authored for this deployment. It needs both a Node runtime (the
# Next.js app + GraphQL API) and a real Python interpreter in the SAME
# process: `node-calls-python` embeds Python via a native addon rather than
# shelling out, so the interpreter, its shared library, and crewai's
# (old, 0.11.2-pinned) dependency tree all have to live in this one image.
FROM node:20-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-dev \
    python3-venv \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Python deps first so this layer only rebuilds when requirements.txt changes.
# The site-packages path is captured to a file rather than hardcoded — it
# depends on the apt python3 package's minor version, which this Dockerfile
# doesn't pin — and is reused identically at both build and run time below.
COPY requirements.txt ./
RUN python3 -m venv /app/.venv-py \
    && /app/.venv-py/bin/pip install --no-cache-dir --upgrade pip \
    && /app/.venv-py/bin/pip install --no-cache-dir -r requirements.txt \
    && /app/.venv-py/bin/python3 -c 'import site; print(site.getsitepackages()[0])' > /app/.python-site-packages

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Windows host filesystems don't track a POSIX exec bit, so it can't be
# relied on surviving the COPY above regardless of what git reports locally.
RUN chmod +x /app/docker-entrypoint.sh

# `resolvers.js`/`crew_ai.js` call node-calls-python's addImportPath() at
# module load time, and `next build` statically loads the /api/graphql route
# to collect its page data — so PYTHON_SITE_PACKAGES has to be a real value
# during the build, not only at container start (docker-entrypoint.sh sets
# the same two vars again for `next start`, from the same cached file).
ENV CREW_AI_PY_FILE=/app/src/app/api/graphql/crew_ai.py
RUN export PYTHON_SITE_PACKAGES="$(cat /app/.python-site-packages)" \
    && npx prisma generate \
    && npm run build

EXPOSE 3000

ENTRYPOINT ["/app/docker-entrypoint.sh"]
