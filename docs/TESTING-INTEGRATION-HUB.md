# Testing the Integration Hub (Sprint 7)

How to exercise every part of the Integration Hub for real — no vendor accounts
required for most of it.

The principle throughout: **nothing in this hub simulates anything.** A connector
probe is an HTTP request or a database connection. A webhook delivery is a real
signed POST with real retries. An MCP start opens a real JSON-RPC session. So
testing it means giving it something real to talk to, which is what the fixtures
in `backend/devtools/` are for.

---

## 1. Prerequisites

```powershell
cd backend
.venv\Scripts\activate
python manage.py syncschema      # creates the Sprint 7 tables if missing
python -m app.db.seed            # optional: sample marketplace assets
python manage.py runserver       # 127.0.0.1:8000
```

Then the frontend on `http://localhost:3000/integrations`.

---

## 2. Connectors — no credentials needed

Two connectors in the catalogue talk to services you are already running, so
they can be proven end to end without signing up for anything.

### Ollama

**Connectors** tab → search `Ollama` → **Install**. Leave the server URL blank
to accept the default `http://127.0.0.1:11434`.

Expected: status **Installed**, then

- the network icon (**Test the connection now**) reports reachable with a latency
- **Sync** returns one record per model you have pulled

### MySQL

**Connectors** tab → search `MySQL` → **Install**, and point it at this
platform's own database:

| Field | Value |
|---|---|
| Host | `127.0.0.1` |
| Port | `3307` |
| Database | `primeagenticos` |
| Username / Password | from `DATABASE_URL` in `backend/.env` |

Expected: **Sync** reports `schemas`, `tables` and `views` counts read from the
live catalogue.

### What to look for

- Install runs a probe immediately. A wrong password lands the connector in
  **Error** with the vendor's own message, not a generic failure.
- Clearing a password field and saving does **not** wipe the stored one — blank
  means "unchanged".
- The credential never appears in any API response. Check the Network tab.

### Any other connector

The remaining 35 need a real token. Install one, paste the credential, and the
same three steps apply. A connector whose required field is empty says which
field is missing rather than failing later with a 401.

---

## 3. MCP servers — use the demo server

```powershell
python devtools/mcp_demo_server.py 9100
```

A real MCP endpoint: `initialize`, `tools/list`, `resources/list`,
`prompts/list`, `tools/call` over JSON-RPC. It exposes 3 tools, 2 resources and
1 prompt.

**MCP servers** tab → **Register server**

| Field | Value |
|---|---|
| Transport | `http` |
| Endpoint | `http://127.0.0.1:9100/rpc` |

Then, in order:

1. **Registering does not connect.** The row appears as **Stopped**. That is
   deliberate — adding a server should not fire traffic at it.
2. **Start** (▶). Status goes **Running**; tools/resources/prompts counts fill
   in; the version becomes `2.1.0`, read from the server's own `initialize`
   reply; capabilities show `tools, resources, prompts`.
3. **Inspect** (👁) lists what the server exposes.
4. Open the **Tools** page. Three new tools named `mcp:Demo MCP/…` are there —
   the server's tools mirrored into the platform catalogue, callable by agents.
5. **Stop** (■). Go back to **Tools**: those three are **gone**. Stopping
   withdraws them so no agent can route to a server that is out of service.
   This is the check that distinguishes a real stop from a repainted chip.
6. **Restart** (↻) brings them back.

To test failure handling, stop the demo server (Ctrl-C) and press **Start**. The
row lands in **Error** carrying the connection refusal.

---

## 4. Webhooks

### Outgoing

```powershell
python devtools/webhook_receiver.py 9200
```

**Webhooks** tab → **New webhook** → direction **Outgoing**, endpoint
`http://127.0.0.1:9200/hook`.

Press **Test** (➤). The receiver's terminal prints the event, the delivery id
and the payload. The dialog reports the status code, attempt count and elapsed
time.

**To verify the signature is real**, reveal the webhook's secret (🔑) and restart
the receiver with it:

```powershell
python devtools/webhook_receiver.py 9200 <the-secret>
```

Press **Test** again — the receiver now prints `signature verified`. That
proves the HMAC covers `<timestamp>.<body>`, not just that a request arrived.

**To watch the retry policy**, edit the webhook's endpoint to
`http://127.0.0.1:9200/hook?fail=1`. The receiver answers 500 on purpose. With
`retryCount = 2` you will see three attempts in the receiver's terminal, backing
off, and the delivery recorded as **Failed** with `attempts: 3`.

### Incoming

**New webhook** → direction **Incoming**. The endpoint is generated for you —
this one the platform *serves*.

**Test** (➤) returns the URL, the signature header name, a sample body and a
valid signature for it. Paste them into `curl`:

```bash
curl -X POST "<endpoint>" \
  -H "Content-Type: application/json" \
  -H "X-PrimeAgentic-Signature: <sampleSignature>" \
  -d '<sampleBody>'
```

Expected `{"received": true, "processed": true}`. Now change one character of
the signature and repeat: **401**, and the attempt appears in **Delivery
history** as **Rejected**. Send it with no signature header at all: **401**
again.

That endpoint takes no bearer token — an upstream system cannot hold a platform
session — so the signature is the only thing standing between it and the event
bus. Worth confirming yourself.

---

## 5. Marketplace

Every install materialises a real object. The point of the test is to go and
find that object somewhere else in the platform.

| Install this | Then look here |
|---|---|
| **Contract Clause Analyst** (Prompt) | Knowledge Studio → a new chatflow with that system prompt |
| **Incident Triage Template** (Template) | Workflow Studio → a new **Draft** workflow with 3 nodes |
| **Vendor Risk Playbook** (Knowledge Pack) | Knowledge Studio → a knowledge base with 2 documents, parsed, chunked and embedded |
| **Retrieval Quality Baseline** (Evaluation) | its cases are run and scored on install |
| any **Agent** listing | Agents page |

Also worth checking:

- **Rate** an asset twice as the same user — the count stays at 1 and the score
  is replaced, not added.
- **Remove** an installed asset — the object it created is deleted with it.
  Evaluation runs are the exception and are kept, because they record what was
  actually measured.
- Installing the same asset twice is refused with a clear conflict.

The Knowledge Pack install needs Ollama up, since it embeds as it ingests. If
embeddings are unavailable the install fails and rolls the base back rather than
leaving an empty one.

---

## 6. OAuth

Without client credentials, every provider card reads **Not configured** and
names the two variables to set. Press **Connect** on one — the API refuses with
422 and the same message. That refusal is the correct behaviour and worth
seeing.

To go further you need a real OAuth app. Register one with any provider, set
its redirect URI to `http://localhost:8000/api/v1/integrations/oauth/callback`,
then in `backend/.env`:

```
OAUTH_GITHUB_CLIENT_ID=...
OAUTH_GITHUB_CLIENT_SECRET=...
INTEGRATION_OAUTH_REDIRECT_URI=http://localhost:8000/api/v1/integrations/oauth/callback
```

Restart the backend. The card becomes connectable; **Connect** opens the real
consent screen in a popup, and on approval the account name, granted scopes and
token expiry appear on the card.

---

## 7. API gateway

**API gateway** tab → **Register endpoint**. The simplest real target is this
platform's own liveness route:

| Field | Value |
|---|---|
| Method | `GET` |
| URL | `http://127.0.0.1:8000/api/v1/health` |
| Authentication | None |

Press ▶. Expected: HTTP 200, the elapsed time, and the JSON body.

Register a second one with a bearer token against a URL that does not exist. The
credential is stored but never returned — confirm in the Network tab that
neither the create response nor the list contains it. The call is made by the
backend, so the token is never handed to the browser.

---

## 8. Monitoring

**Overview** tab → **Probe now**.

This is the only action that goes out to the network; loading the page shows
what the last probe found. Each installed connector, running MCP server, active
webhook and OAuth connection gets a health row.

The property worth testing: **availability is measured across probes, not
restated from the last one.** Probe with Ollama running, stop Ollama, probe
twice more, restart it and probe again. The row will show something like 50%
with the last check succeeding — a row can read healthy-ish while its last probe
failed, and that is the honest picture rather than a number that swings between
0 and 100.

A **disabled** connector is not counted as downtime. Disable one, probe, and its
row stays healthy with detail `Disabled` and its check counter unmoved.

---

## 9. Automated suites

```powershell
cd backend
.venv\Scripts\activate
python -m pytest tests/test_integration_hub.py -v   # 71 Sprint 7 tests
python -m pytest tests/ -q                          # 377 total
python smoke_sprint7.py                             # 96 live HTTP checks
```

`smoke_sprint7.py` boots the whole stack against a throwaway SQLite database,
logs in, and drives every route through the real request cycle. It leaves no
trace on your MySQL.

---

## Cleaning up

The fixtures are ordinary processes — Ctrl-C stops them. Anything created during
testing is removed from the console: connectors via **Remove**, MCP servers via
the bin icon, webhooks via **Delete**, marketplace assets via **Remove**.
