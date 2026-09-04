# PrimeAgenticOS

Enterprise-grade **Agentic AI Operations console** — a control plane for creating,
orchestrating, monitoring and governing AI agents, multi-agent crews, workflows,
memory and knowledge graphs.

```
primeagenticos/
├── backend/          Django 5.1 · DRF · Channels · SQLAlchemy 2.0 · JWT · MySQL/SQLite
├── frontend/         Next.js 15 · MUI v7 · Framer Motion · Zustand
└── docker-compose.yml
```

---

## Build status

| Phase | Scope | Status |
|---|---|---|
| **1 — Foundation** | Auth, shell, theme, dashboard, docker skeleton | ✅ Complete |
| **2 — Agent Runtime** | Agent Builder, Tool Catalog, Dynamic Crew | ✅ Complete |
| **3 — Orchestration** | Workflow Studio, Approvals, live Monitoring | ✅ Complete |
| **4 — Knowledge** | Memory Explorer, GraphRAG Explorer | ✅ Complete |
| **5 — Ecosystem** | Marketplace, Administration, Settings | ✅ Complete |
| **6 — Polish** | MySQL, docker-compose, final QA | ✅ Complete |

**All 13 screens are built.** Nothing in the sidebar is marked `soon`.

n8n and Dify are surfaced as live connection status in **Settings** and as
executable workflow nodes, rather than as two separate near-empty consoles —
their clients are real and activate the moment credentials are set.

---

## Quick start (local, no infra required)

The backend defaults to SQLite and seeds itself on boot, so two terminals is all
you need.

### 0. Local model runtime (required for real agents)

Agents run on a local model — no API key, no cost, works offline.

```bash
# https://ollama.com/download
ollama pull qwen2.5:7b          # reasoning model (supports tool calling)
ollama pull nomic-embed-text    # embeddings, for Phase 4 memory
ollama serve                    # usually already running
```

Any pulled model works; `OLLAMA_DEFAULT_MODEL` picks the default. On a slower
machine, `qwen2.5:1.5b` responds in ~2s instead of ~15s with weaker reasoning.
Check what the API can see at **`GET /api/v1/llm/health`**.

## Execution engines

Every layer can be executed by more than one real runtime. The choice is made
per asset, not globally, because the engines have genuinely different strengths.
All of them share the same tool registry, the same local model and the same
result shape, so the UI is engine-agnostic.

| Layer | Engines | Selected in |
|---|---|---|
| **Agent** | PrimeAgenticOS · **LangChain 1.3** · **DeepAgents** | Agent Builder → Execution runtime |
| **Crew** | PrimeAgenticOS · **CrewAI 1.15** | Crew Designer → Execution engine |
| **Workflow** | PrimeAgenticOS · **LangGraph 1.2** | Workflow Studio → Engine |

**Why keep a native runtime at all?** It is ~4× faster, produces a per-call tool
trace with real timings, and needs no checkpoint store. The others earn their
place where their model is a better fit:

- **LangGraph** — the only engine whose pause semantics are real. An approval
  node calls `interrupt()`, the SQLite checkpointer persists the exact position,
  and `Command(resume=…)` continues from there. A rejected gate routes to `END`
  via a conditional edge, so the rest of the graph never runs.
- **CrewAI** — role-based crews with a manager. Cannot pause mid-run, so gated
  crews should stay on the native runtime.
- **DeepAgents** — planning, a virtual filesystem and sub-agents. Worth the
  extra tokens on long multi-step work, wasteful on short tasks.

**Observability.** LangSmith traces every LangChain, LangGraph and DeepAgents
run automatically once `LANGSMITH_API_KEY` is set; without it runs execute
normally and untraced, and the status endpoint says so. **Langflow** is a
separate service — set `LANGFLOW_BASE_URL` to list and run its flows.

Live status for all of it: `GET /api/v1/llm/agent-engines`,
`/llm/workflow-engines`, `/llm/engines`, `/llm/integrations` — also rendered in
**Settings → Runtime & connections**.

> **Dependency note.** The LangChain family installs into the main environment.
> CrewAI stays in the isolated sidecar described below. That split is
> deliberate, not accidental.

### 0b. CrewAI engine (optional, isolated)

Crews can run on **either** engine, chosen per crew in the Crew Designer.

CrewAI runs in its own virtualenv, driven as a subprocess. The original reason
was a hard pin conflict with FastAPI's `starlette < 0.42`, which no longer
applies now that the API is Django; it stays isolated because CrewAI pulls a
large transitive tree of its own and a resolver conflict there should not be
able to take the API environment down with it:

```bash
cd backend
python -m venv .venv-crewai
.venv-crewai\Scripts\pip install crewai sqlalchemy httpx pypdf python-docx PyMySQL
```

Tool implementations are **not** duplicated — the sidecar imports the same
`app.services.tools` registry, so Calculator/SQL/Python behave identically under
both engines. Check with `GET /api/v1/llm/engines`; if the sidecar is missing,
the CrewAI option is simply disabled in the UI.

| | Native runtime | CrewAI |
|---|---|---|
| Mid-run approval gates | ✅ pause & resume | ❌ CrewAI owns the loop |
| Per-step tool trace | ✅ per call | ➖ per task only |
| Speed (1 agent, local 7B) | ~8s | ~20s |
| Library | this app | real `crewai` |

### 0c. DSPy engine (optional, isolated)

The fourth platform pillar: **DSPy** (`/dspy`, `/dspy/console`) — programmatic
LM pipelines built from a typed signature, a module (Predict/ChainOfThought/
ReAct/ProgramOfThought) and a real teleprompter optimizer, all run against the
real Stanford DSPy library. Like CrewAI, DSPy is a Python framework with no
self-hostable web product to link to, so it runs the same way: isolated in its
own virtualenv, driven as a subprocess.

```bash
cd backend
python -m venv .venv-dspy
.venv-dspy\Scripts\pip install dspy optuna sqlalchemy httpx PyMySQL
```

`optuna` is required by the `MIPROv2` optimizer only; the others
(`BootstrapFewShot`, `BootstrapFewShotWithRandomSearch`, `COPRO`) do not need
it, but installing it up front keeps every optimizer option available in the
UI. Check with `GET /api/v1/dspy/engine/status`; if the sidecar is missing,
program execution/evaluation/optimization fail honestly with a 503 rather
than faking a result.

### 1. Backend → http://localhost:8000

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python manage.py runserver      # binds 127.0.0.1:8000 from settings
```

`runserver` needs no address: `HOST`/`PORT` in `config/settings.py` are applied
by `manage.py` when none is given, because the frontend's
`NEXT_PUBLIC_API_BASE_URL` and `CORS_ORIGINS` both hard-code port 8000 and a
server that drifts elsewhere breaks the UI silently.

Django admin over all 26 tables at **http://localhost:8000/django-admin/**.

### 2. Frontend → http://localhost:3000

```bash
cd frontend
npm install
npm run dev
```

### Demo accounts

| Email | Password | Role |
|---|---|---|
| `admin@primeagentic.ai` | `Prime@123` | Administrator |
| `operator@primeagentic.ai` | `Prime@123` | Operator |
| `viewer@primeagentic.ai` | `Prime@123` | Viewer |

The login screen has a **Use demo** button that fills the admin credentials.

---

## Quick start (Docker)

Brings up MySQL, Redis, Neo4j, Chroma, the API and the UI together, with the
database seeded automatically:

```bash
docker compose up --build
```

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| API + docs | http://localhost:8000/docs |
| Neo4j Browser | http://localhost:7474 |
| Chroma | http://localhost:8001 |

> Neo4j, Redis and Chroma are provisioned now but are first *used* in Phases 3–4.

---

## Demo click-through

1. **Login** — note the animated brand panel; hit **Use demo**, then **Sign in**.
2. **Dashboard** — KPI tiles count up on entry, charts animate in, the sidebar
   footer shows live service health.
3. **Agents** — six seeded agents. Search "invoice" to filter. Open **New agent**
   to show the builder: provider/model, temperature, memory and GraphRAG toggles,
   and tool attachment.
4. **Run an agent** — press ▶ on a card. The drawer streams a tool trace with
   per-tool latency, token usage and the reasoning output, then records the run
   in history.
5. **Tools** — ten tools with health, call counts and rolling latency. Hit
   **Execute** on Calculator; the latency average updates live. Toggle one off
   and it becomes unselectable in the agent builder.
6. **Dynamic Crew** — pick *Contract Review Crew*, give it a brief, **Execute
   crew**. Three agents run in hierarchical mode with per-step output. Open the
   editor to reorder members and switch execution strategy.
7. **Workflow Studio** — pick *Knowledge Base Sync* and **Run**: it completes end
   to end and every node turns green with its timing.
8. **The money shot** — switch to *Invoice Processing* and **Run**. It executes
   three nodes, then **stops** at the amber approval gate; the nodes after the
   gate stay untouched.
9. **Approvals** — the gate is already waiting in **Pending**, linked to the run
   and carrying the invoice context. Approve it with a note.
10. **Back to the Studio** — the run resumed on approval and completed. (Reject
    instead, and the run is cancelled and the remaining nodes never execute.)
11. **Monitoring** — open it *before* step 8 on a second screen if you can: the
    whole sequence streams in live over WebSocket, including
    `Approval required` → `approved by Aarav Sharma` → post-gate nodes.
12. **Dark mode** — toggle in the top bar. It persists across reloads with no
    flash, because the theme is stamped before first paint.
13. **Reload the page** — the session restores from the persisted JWT.

---

## Architecture notes

**Auth.** JWT access + refresh. Access tokens carry `sub`, `email` and `role`;
refresh tokens are type-tagged so an access token cannot be replayed as a refresh
token. The Axios layer refreshes on `401` with a **single-flight** guard, so
concurrent failures share one refresh and replay once it resolves.

**Theming.** MUI CSS-variable colour schemes, not two theme objects. The same `sx`
compiles to the same Emotion class in both modes and only the variable values
change under `html[data-theme="dark"]` — which makes an SSR/client theme mismatch
structurally impossible. Consequence for contributors: **never call `alpha()` on
`theme.palette.*`** (those are `var()` strings at runtime). Use the pre-mixed
`palette.agentic.*` tints or a channel token:
`rgba(${theme.vars.palette.primary.mainChannel} / 0.1)`.

**Charts.** Colours live in `theme/vizTokens.ts` and were checked with a palette
validator against the real card surfaces rather than picked by eye. Time series
use one validated hue each; the approvals panel uses the fixed status palette in a
specific order (`good → warning → critical → serious`) that keeps adjacent pairs
above the colour-blindness and normal-vision separation floors. Every status
segment is directly labelled, so colour is never the sole encoding.

**Database.** `DATABASE_URL` selects the backend: SQLite for zero-infra local dev,
MySQL otherwise. The full test suite passes against **both** — verified on MySQL
8.0.45 with all 17 tables created and seeded. Tables are created on startup for
the MVP; Alembic takes over before production.

```bash
# Run the stack against real MySQL instead of SQLite
docker run -d --name prime-mysql -p 3307:3306 \
  -e MYSQL_ROOT_PASSWORD=rootpassword -e MYSQL_DATABASE=primeagenticos \
  -e MYSQL_USER=prime -e MYSQL_PASSWORD=prime mysql:8.0

# then, in backend/.env:
DATABASE_URL=mysql+pymysql://prime:prime@127.0.0.1:3307/primeagenticos
```

> Port 3307, not 3306 — this machine already runs a native `mysqld`. Every
> container port in `docker-compose.yml` is offset for the same reason
> (Neo4j 7475/7688, Qdrant 6335, Redis 6380), so the stack can start without
> colliding with what you already have running.

**Agent runtime — real inference, no simulation.** `agent_factory.execute()`
sends the agent's stored system prompt, model and temperature to the configured
provider, offers its attached tools as callable functions, executes whatever the
model asks for, feeds the result back, and loops until the model answers or hits
`LLM_MAX_TOOL_ITERATIONS`. Durations and token counts come from the provider.

Default provider is **Ollama**, running locally: no API key, no per-token cost,
works offline. Anthropic and OpenAI sit behind the same interface for when a key
is available. If the model server is unreachable the run fails with a 503 — it
never invents output, because an agent that appears to answer when nothing ran
is worse than one that reports it could not run.

The model dropdown in the Agent Builder lists **only models actually pulled on
this machine** (`GET /llm/models`), so an agent cannot be configured with
something that cannot run.

**Tools do real work.** Calculator evaluates via an AST walk (so `__import__`
is rejected, not executed); SQL Query runs read-only SELECTs against the real
database and blocks writes; Python Sandbox executes in an isolated subprocess
with a hard timeout; Web Browser and REST Client make real HTTP calls; Document
Parser extracts from real PDF/DOCX.

**Unconfigured is not the same as broken.** SAP, SMTP, Slack and Dify report
exactly which environment variable they need, rather than returning a fabricated
success. In a workflow these become **skipped** steps: the run continues and
completes, and the run summary names what did not happen. Only a genuine error
halts a pipeline.

**The dashboard is measured, not decorated.** Every KPI, chart, table row and
timeline entry on the overview screen is read from a live source on each
request — the relational store for runs and approvals, Qdrant for the vector
count, Neo4j for the graph count — and uptime is real process uptime. Where
there is no prior window to compare against, the trend chip is omitted rather
than invented. The sidebar status badge probes every dependency on a 30s
interval and turns red, naming the service, when one is actually down.

> ⚠️ The Python Sandbox is *bounded*, not *secure*. `-I` isolation plus a kill
> timeout stops runaway loops and env leakage; it is not a defence against
> hostile code. A production deployment must run it in a container with no
> network and a read-only filesystem.

**Crew resilience.** A member that cannot run (disabled, deleted) produces a
*failed step*, not a failed crew — the run continues and the operator sees
exactly which member blocked it. An empty crew is still rejected up front with a
409, since there is nothing to execute.

**Workflows.** The node/edge graph the React Flow canvas saves *is* the execution
plan — there is no second representation to keep in sync. The executor starts at
the trigger node and follows outgoing edges, dispatching each node by its
`data.kind` to the agent factory, crew service or tool loader.

**Approval gates are real, not a status field.** Hitting an approval node parks
the run as `AwaitingApproval` with `current_node` recorded *in the row*, then
raises a linked Approval. Deciding it calls back into `workflow_executor.resume()`,
which continues from that node (approve) or cancels the run (reject). Because the
position is persisted rather than held in memory, a parked run survives a server
restart. A cyclic graph is bounded by a node-visit cap rather than hanging.

**Event bus.** Publishers run in Django's sync request path, so the bus is a
`deque` (atomic `append` under the GIL) rather than an asyncio queue — no
`run_coroutine_threadsafe` juggling at every call site. The Channels consumer
polls for events past the sequence number it last sent. Redis pub/sub replaces
this for multi-process deployments; `publish()` is the only signature callers
depend on. The socket authenticates via a token query parameter, because the
browser WebSocket API cannot set an `Authorization` header.

**Why Django owns HTTP but SQLAlchemy still owns queries.** The migration off
FastAPI moved the transport layer only. Django/DRF handles routing, auth,
permissions, the admin and the WebSocket; the ~6,700 lines of service code kept
their SQLAlchemy queries and their Pydantic response schemas. Reusing those
schemas is *why* the responses are byte-identical to what the frontend was
built against — the contract was never re-expressed by hand. Django's ORM
models in `core/models.py` map the same tables (unmanaged) and back the admin.
Migrating the services to the Django ORM is a separate, incremental change.

---

## Configuration

Copy `backend/.env.example` → `backend/.env` to override defaults.

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `mysql+pymysql://prime:prime@127.0.0.1:3307/primeagenticos` | MySQL 8; use `@mysql:3306` inside compose |
| `SECRET_KEY` | dev value | **Change in production** |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | Access token lifetime |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated allowlist |
| `SEED_ON_STARTUP` | `true` | Load demo data on boot |
| `OLLAMA_DEFAULT_MODEL` | `qwen2.5:7b` | Model agents run on |
| `LLM_TIMEOUT_SECONDS` | `300` | Local CPU inference is slow; be generous |
| `LLM_MAX_TOOL_ITERATIONS` | `4` | Caps the tool-use loop |
| `N8N_BASE_URL` / `N8N_API_KEY` | `http://127.0.0.1:5678` | Ships in compose; webhooks need no key |
| `LANGFLOW_BASE_URL` / `LANGFLOW_API_KEY` | `http://127.0.0.1:7860` | Ships in compose; key must be minted (see `.env.example`) |
| `DIFY_BASE_URL` / `DIFY_API_KEY` | `https://api.dify.ai/v1` / blank | Paste a Dify Cloud app key to enable Dify nodes |

**Performance note.** A 7B model on CPU takes ~15–20s per agent turn (~2s once
warm on GPU). A three-agent crew is therefore ~45s. The frontend gives execution
endpoints a 10-minute ceiling for this reason while keeping a short timeout
everywhere else, and `OLLAMA_KEEP_ALIVE` holds the weights resident so only the
first call pays the ~20s load.

Frontend config lives in `frontend/.env.local` (`NEXT_PUBLIC_API_BASE_URL`).

---

## Verification

```bash
# Backend — stop the API first, then:
cd backend && .venv\Scripts\python -m pytest   # or run the smoke scripts

# Frontend — stop `npm run dev` first; dev and build share .next and
# a concurrent build fails with a stale-cache PageNotFoundError.
cd frontend && npx tsc --noEmit && npm run build
```

Both phases were verified end-to-end in a real browser, with **zero console,
hydration or React warnings** in either colour mode:

- **Phase 1** — login → dashboard → dark mode → sidebar collapse → tablet
  viewport → reload.
- **Phase 2** — agent search/filter → create agent → run agent with tool trace →
  execute a tool → filter catalog → run a 3-agent crew → edit crew → delete
  agent, plus 37 backend API assertions covering CRUD, validation, RBAC, clone
  semantics, disabled-agent handling and crew orchestration.
- **Phase 4/5** — real Qdrant semantic search (a query with no shared keywords
  returns the right memory), the live Neo4j graph, marketplace install creating a
  genuinely runnable agent, API-key hashing, RBAC denial for non-admins, and
  password change round-trip. 72 further backend assertions.
- **Phase 3** — render the canvas → inspect a node → run an automated workflow →
  run a gated workflow and watch it park → approve from the dashboard → confirm
  the run resumed → live WebSocket metrics and event stream, plus 37 backend
  assertions covering graph traversal, gate parking, resume-on-approve,
  cancel-on-reject, double-decision rejection, escalation, HITL queue ordering
  and monitoring.
