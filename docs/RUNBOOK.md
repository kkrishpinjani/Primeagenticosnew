# PrimeAgenticOS — Operational Runbook

Procedures for running the platform. Each section states the symptom, how to
confirm it, and what to do — in that order, because acting before confirming is
how a small incident becomes a large one.

---

## 1. Health checks

| Check | Command | Healthy |
|---|---|---|
| API alive | `curl localhost:8000/health` | `200` |
| Runtime health | `curl localhost:8000/api/v1/runtime/health` | `status: ok` |
| Prometheus scrape | `curl localhost:8000/api/v1/monitoring/metrics` | metric lines |
| Vector store | `curl localhost:8000/api/v1/knowledge/health` | `vectorStore.available: true` |
| Frontend | `curl localhost:3000` | `200` |

`runtime/health` returns `degraded` when unacknowledged alerts exist and
`critical` when any is Critical. Neither means the API is down — check `/health`
before escalating.

---

## 2. Starting and stopping

**Local**

```bash
# Backend (port 8000 comes from settings; no address argument needed)
cd backend && ./.venv/Scripts/python.exe manage.py runserver

# Frontend
cd frontend && npm run dev

# Workers (only when CELERY_ENABLED=true)
cd backend && celery -A app.worker.celery_app worker --loglevel=info
cd backend && celery -A app.worker.celery_app beat --loglevel=info
```

**Docker**

```bash
docker compose up -d
docker compose logs -f backend
docker compose down            # add -v to discard volumes
```

**Kubernetes**

```bash
helm upgrade --install prime deploy/helm/primeagenticos \
  --namespace prime --create-namespace \
  --set secrets.secretKey="$(openssl rand -hex 32)"

kubectl -n prime rollout status deploy/prime-primeagenticos-backend
```

---

## 3. Incidents

### 3.1 Backend will not start

**Confirm** — `docker compose logs backend` or the pod log.

| Log line | Cause | Action |
|---|---|---|
| `Can't connect to MySQL` | DB not ready | Wait for the healthcheck; check `DATABASE_URL` |
| `error while attempting to bind` | Port 8000 already held | `netstat -ano \| grep :8000`, stop the old process |
| `NameError` / `ImportError` | Bad deploy | Roll back; run `pytest` against the commit |

A stale process holding port 8000 is the most common cause locally, and it
serves **old code** — so new endpoints return 404 while the app looks healthy.
Confirm with `curl localhost:8000/openapi.json | grep <new-route>`.

### 3.2 Workflows fail immediately

**Confirm** — open Runtime Ops → Executions, inspect the failed run, read the
step that errored.

| Detail | Cause | Action |
|---|---|---|
| `No agent bound to this node` | Graph misconfigured | Bind an agent in the Studio |
| `Cannot reach the local model server` | Ollama down | `ollama serve` |
| `Model … is not pulled` | Missing model | `ollama pull qwen2.5:7b` |
| `node limit exceeded` | Cycle in the graph | Remove the loop |

### 3.3 Semantic search returns nothing

**Confirm** — `curl localhost:8000/api/v1/knowledge/health`.

1. `vectorStore.available: false` → Qdrant is down. `docker compose up -d qdrant`.
2. `embeddingModel.available: false` → `ollama pull nomic-embed-text`.
3. Both healthy but no results → records were stored while embedding was down.
   Check `agenticos_memories_embedded` against `agenticos_memories_total`, then
   re-embed:
   ```bash
   curl -X POST localhost:8000/api/v1/memory/reembed -H "Authorization: Bearer $TOKEN"
   ```
   Documents show **Failed** with "use Reindex"; hit Reindex per document.

### 3.4 A run is stuck

A run `Running` for more than 15 minutes raises an alert automatically.

```bash
# Inspect
curl localhost:8000/api/v1/runtime/executions/<runId> -H "Authorization: Bearer $TOKEN"

# Cancel — also withdraws any approval gate it left open
curl -X POST localhost:8000/api/v1/runtime/executions/<runId>/cancel \
  -H "Authorization: Bearer $TOKEN"
```

With `CELERY_ENABLED=false` execution is synchronous, so a "stuck" run usually
means the API process died mid-run. The row stays `Running` because nothing was
left to finish it; cancel it and retry.

### 3.5 Queue is backing up

**Confirm**

```bash
celery -A app.worker.celery_app inspect active
celery -A app.worker.celery_app inspect reserved
redis-cli llen celery
```

Scale workers: `kubectl -n prime scale deploy/prime-primeagenticos-worker --replicas=6`.

Each worker holds one task at a time by design (`worker_prefetch_multiplier=1`),
so depth grows linearly with load — throughput comes from replicas, not prefetch.

### 3.6 Alerts will not clear

Alerts are keyed by fingerprint and only reappear once acknowledged **and** the
condition recurs. If one returns immediately after acknowledgement, the
underlying condition is still true — fix that rather than re-acknowledging.

---

## 4. Routine operations

### Rotate the signing key

Rotating `SECRET_KEY` invalidates every issued token — all users are signed out.
Do it during a maintenance window.

```bash
helm upgrade prime deploy/helm/primeagenticos \
  --reuse-values --set secrets.secretKey="$(openssl rand -hex 32)"
```

The deployment carries a `checksum/secrets` annotation, so pods roll
automatically when the secret changes.

### Back up

```bash
docker compose exec mysql mysqldump -u root -p primeagenticos > backup-$(date +%F).sql
docker compose exec qdrant tar czf - /qdrant/storage > qdrant-$(date +%F).tar.gz
docker compose exec neo4j neo4j-admin database dump neo4j --to-stdout > neo4j-$(date +%F).dump
```

Back up MySQL **and** Qdrant together. MySQL holds the memory rows, Qdrant the
vectors; restoring one without the other leaves records that cannot be searched
or vectors pointing at rows that no longer exist.

### Enable SSO

```bash
OIDC_ISSUER=https://login.microsoftonline.com/<tenant>/v2.0
OIDC_CLIENT_ID=...
OIDC_CLIENT_SECRET=...
OIDC_DEFAULT_ROLE=viewer
```

Register the callback URL with the provider. New users are provisioned on first
sign-in with no password — they cannot use the password endpoint, by design. Set
`OIDC_AUTO_PROVISION=false` to require accounts be created in advance.

### Enable tracing

```bash
OTEL_ENABLED=true
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
```

Tracing failures never affect request handling — a missing collector logs a
warning and nothing more.

---

## 5. Prometheus

Scrape `/api/v1/monitoring/metrics`. Set `METRICS_TOKEN` and pass it as
`?token=…` on anything but a private network.

Alerts worth defining:

```yaml
- alert: WorkflowFailureRateHigh
  expr: rate(agenticos_workflow_runs_total{status="Failed"}[15m]) > 0.2
  for: 10m

- alert: MemoryIndexIncomplete
  # Unembedded records are invisible to retrieval — this is why an agent
  # "forgets" something that was definitely stored.
  expr: agenticos_memories_embedded < agenticos_memories_total
  for: 30m

- alert: CriticalRuntimeAlerts
  expr: agenticos_alerts_open_by_severity{severity="Critical"} > 0
  for: 5m
```

---

## 6. Tests

```bash
cd backend  && pytest -q      # 187 tests
cd frontend && npm test       # 15 tests
cd frontend && npm run build
```

CI runs all of these plus `helm lint` on every push.

---

## 7. Escalation

1. Capture `runtime/health`, `runtime/statistics`, and the failing run's
   inspection payload.
2. Capture logs: `docker compose logs --tail 200 backend` or
   `kubectl -n prime logs deploy/…-backend --tail 200`.
3. Note recent deploys — most incidents follow a change.
4. Roll back before debugging forward if the platform is unavailable:
   `helm rollback prime`.
