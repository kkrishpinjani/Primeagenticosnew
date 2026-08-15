# Integration Hub — demo script

**Runtime:** ~7 minutes · **Audience:** stakeholders, technical or mixed

The through-line of this demo is one claim, made four times in four different
ways: **nothing here is mocked.** Every number on screen was measured, every
connection is a real connection. That is the thing worth proving, because it is
the thing an audience assumes is faked.

---

## Setup (do this before anyone is watching)

Four terminals, two of them **visible on screen during the demo** — the audience
watching traffic arrive live is half the proof.

```powershell
# Terminal 1 — backend (can be minimised)
cd backend; .venv\Scripts\activate; python manage.py runserver

# Terminal 2 — frontend (can be minimised)
cd frontend; npm run dev

# Terminal 3 — MCP demo server        ** KEEP VISIBLE **
cd backend; .venv\Scripts\activate; python devtools/mcp_demo_server.py 9100

# Terminal 4 — webhook receiver       ** KEEP VISIBLE **
cd backend; .venv\Scripts\activate; python devtools/webhook_receiver.py 9200
```

Reset to a clean demo state:

```powershell
python devtools/reset_demo.py
```

That leaves the hub inhabited (MCP server registered, webhooks and an API
endpoint in place) but removes what you are going to create live.

**Browser:** two tabs — `localhost:3000/integrations` and a second tab you will
switch to for the Tools page. Zoom to 110%. Dark mode looks better on a
projector.

---

## Beat 1 — The landing view · 30 seconds

**Open the Integration Hub.**

> "This is the Integration Hub. It's the layer that connects the platform to
> everything outside it — enterprise systems, AI providers, and the wider MCP
> ecosystem.
>
> Six summary cards across the top, seven modules underneath: MCP servers,
> connectors, a marketplace, OAuth, webhooks and an API gateway."

**Click the Connectors tab. Scroll slowly.**

> "Thirty-seven connectors across twelve categories. GitHub and GitLab for
> source control. Salesforce and HubSpot for CRM. SAP and Oracle for ERP.
> ServiceNow for ITSM. Snowflake and Postgres. AWS, Azure, Google Cloud.
> OpenAI, Anthropic, Gemini."

*Don't linger. The catalogue is table stakes; the next four beats are the story.*

---

## Beat 2 — MCP is real, not a status chip · 90 seconds

**This is the beat that lands. Take your time.**

**Go to the MCP servers tab.** "Demo MCP" is registered, showing **Stopped**.

> "We've registered a Model Context Protocol server. Note it's Stopped —
> registering doesn't connect. Adding a server shouldn't fire traffic at it as a
> side effect."

**Press Start (▶).** Point at Terminal 3 as the counts fill in.

> "Watch the terminal on the right — that's the actual server. It just received
> an initialize handshake, then tools/list, resources/list and prompts/list."

The row now reads **Running**, 3 tools, 2 resources, 1 prompt, version 2.1.0.

> "Three tools, two resources, one prompt. And the version — 2.1.0 — we didn't
> type that in. The server reported it in its handshake."

**Click Inspect (👁).** Show the tool list, then close.

**Switch to the Tools page in the sidebar.** Point at the three `mcp:Demo MCP/…`
entries.

> "Here's the part that matters. Those tools are now in the platform's own tool
> catalogue. Any agent can call them exactly like a built-in tool. The MCP hop
> is a transport detail — it isn't a second, parallel tool system."

**Back to MCP servers. Press Stop (■).**

**Switch to the Tools page again.** They are gone.

> "Stop didn't grey out a badge. It withdrew the tools. No agent can route to a
> server that's been taken out of service — which is the difference between
> managing something and just displaying it."

**Press Restart (↻).** They come back.

---

## Beat 3 — A connector doing real work · 90 seconds

**Connectors tab → search `Ollama` → Install.** Leave the URL blank.

> "Ollama is our local model server. No credentials needed — I'll just install
> it."

It appears as **Installed**.

> "Installing ran a probe immediately. If that had failed, this would say Error
> right now rather than looking fine and breaking later."

**Press Sync (⟳).** Result: 5 records.

> "Five models. That's how many are actually pulled on this machine."

**Now search `MySQL` → Install.** Fill in:

| Field | Value |
|---|---|
| Host | `127.0.0.1` |
| Port | `3307` |
| Database | `primeagenticos` |
| Username | `prime` |
| Password | `prime` |

*(from `DATABASE_URL` in `backend/.env` — check yours before the demo)*

**Press Sync.** Result: 58 records — 3 schemas, 55 tables, 0 views.

> "That opened a real database connection and read the catalogue. Three schemas,
> fifty-five tables. Nobody typed those numbers in."

**Optional — the honesty beat (worth 20 seconds if the room is technical):**

Search `GitHub` → Install → paste any junk into the token → Install.

> "And when it can't work, it says so in the vendor's own words —"

Point at the Error status: `401: Bad credentials`.

> "— rather than recording a success it didn't have."

---

## Beat 4 — The marketplace creates real objects · 75 seconds

**Marketplace tab.** Point at the type filter.

> "Seven asset types — agents, workflows, tools, prompts, knowledge packs,
> templates and evaluation suites."

**Filter to Prompt → install "Contract Clause Analyst".**

The dialog says: *installed as a chatflow*.

**Switch to Knowledge Studio in the sidebar.** The chatflow is there.

> "Installing didn't file a record in the marketplace. It created a working
> chatflow in the Knowledge Studio, with its system prompt, its retrieval
> settings, ready to run. Different module, real object."

**Back to Marketplace → filter to Template → install "Incident Triage Template".**

**Switch to Workflow Studio.** The draft workflow is there with three nodes.

> "Same again — a draft workflow you can open and edit. Every asset type
> materialises into something the platform can actually run."

---

## Beat 5 — Webhook security · 75 seconds

**Webhooks tab.** Two webhooks, one each direction.

**Press Test (➤) on "Demo outgoing".** Point at Terminal 4.

> "There's the delivery, live. Event name, delivery ID, and the payload."

Point at `signature verified` in the terminal.

> "And the signature verified. We sign the timestamp and the body together with
> HMAC-SHA256 — so a captured delivery can't be replayed later."

**Now the incoming one. Press Test (➤).**

> "This one's the other direction — the platform receives. So there's nothing
> for us to call. Instead it hands back the address and the signing recipe an
> upstream system needs."

**Copy the endpoint, sample body and signature into a terminal:**

```bash
curl -X POST "<endpoint>" \
  -H "Content-Type: application/json" \
  -H "X-PrimeAgentic-Signature: <sampleSignature>" \
  -d '<sampleBody>'
```

Result: `{"received": true, "processed": true}`

**Now change one character in the signature. Run it again.** → **401**

> "That endpoint takes no login — GitHub or ServiceNow can't hold a session with
> us. So the signature is the only thing between the open internet and our event
> bus. It's compared in constant time, and a bad one never reaches the bus."

**Show Delivery history.** The rejection is recorded.

> "And every attempt is on the record — succeeded, failed or rejected."

---

## Beat 6 — Close on monitoring · 45 seconds

**Overview tab → press Probe now.**

> "Reading this page is free — it shows what the last probe found. This button is
> the one that goes out to the network."

Health rows appear with measured latency.

> "Every connector, MCP server, webhook and OAuth token, checked for real."

Point at the availability percentages.

> "And availability is counted across every probe we've ever run, not restated
> from the last one. So one bad minute doesn't read as a total outage, and one
> good one doesn't erase a bad week. A row can show ninety-six percent while its
> most recent check failed — and that's the honest picture, not a number that
> swings between zero and a hundred."

**Close:**

> "That's the Integration Hub. MCP server management, thirty-seven enterprise
> connectors, a marketplace for reusable AI assets, OAuth, webhooks, an API
> gateway and operational monitoring — and every number you saw was measured,
> not mocked."

---

## Likely questions

**"Is any of this simulated?"**
> No. There are three drivers — HTTP, SQL through SQLAlchemy, and AWS Signature
> V4 which we implemented directly. Where a connector can't work, it names the
> exact credential or package that's missing rather than reporting a success.

**"What happens when a vendor is down?"**
> The sync job records Failed with the vendor's own error text, the connector
> goes to Error, and the health row's availability drops. The failure is visible
> and attributable, not swallowed.

**"How are credentials stored?"**
> Server-side, never returned by the API. The list contract carries a boolean —
> `authenticated` — not the value. The webhook secret can be revealed, but only
> on an explicit request that's written to the audit log.

**"Can I use OAuth instead of storing a token?"**
> Yes. Connect the account under OAuth, then pick that connection in the
> connector's settings — it borrows the access token, so revoking the connection
> revokes the connector with it. *(Needs client credentials configured; not set
> up on this machine.)*

**"How many MCP servers can it manage?"**
> No limit in the design. Each is a row with its own lifecycle, and discovered
> tools are namespaced by server, so two servers exposing a tool with the same
> name don't collide.

---

## If something breaks

| Symptom | Cause | Fix |
|---|---|---|
| MCP Start fails | demo server not running | restart Terminal 3, press Start again |
| Webhook test fails | receiver not running | restart Terminal 4 |
| Ollama sync returns 0 | no models pulled | `ollama pull qwen2.5:7b`, or skip to MySQL |
| Every route 500s | schema not synced | `python manage.py syncschema`, restart backend |
| A tab is empty | backend restarted mid-demo | press Refresh, top right |

**Recovery line if something fails live:**

> "That's the failure path doing its job, actually — it's telling us exactly
> what it couldn't reach rather than pretending."

Then move on. Don't debug on stage.

---

## Reset between runs

```powershell
python devtools/reset_demo.py
```

Removes the installed connectors and marketplace assets, stops the MCP server,
and leaves everything else in place. Takes about two seconds.
