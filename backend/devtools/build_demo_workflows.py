"""Create/refresh the 4 PrimeAgenticOS demo sales workflows in the real n8n.

Zero third-party credentials: every LLM call goes to the local Ollama server
(reached from the n8n container as host.docker.internal:11434).  Idempotent:
workflows are matched by name, updated in place, then activated.

    python devtools/build_demo_workflows.py
"""
import json
import os
import sys
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ENV = {}
_env_file = os.path.join(HERE, "..", ".env")
for line in (open(_env_file, encoding="utf8") if os.path.exists(_env_file) else []):
    if "=" in line and not line.startswith("#"):
        k, v = line.strip().split("=", 1)
        ENV[k] = v
# Every value can be overridden from the environment (used for the server deploy).
ENV.update({k: v for k, v in os.environ.items() if k.startswith(("N8N_", "DEMO_"))})
BASE = ENV.get("N8N_BASE_URL", "http://localhost:5678").rstrip("/")
if "n8n:5678" in BASE and "DEMO_N8N_KEEP" not in ENV:
    BASE = "http://localhost:5678"
KEY = ENV["N8N_API_KEY"]
OLLAMA = ENV.get("DEMO_OLLAMA_URL", "http://host.docker.internal:11434") + "/api/chat"
MODEL = ENV.get("DEMO_MODEL", "qwen2.5:latest")
OWNER_EMAIL = ENV.get("DEMO_N8N_OWNER_EMAIL", "admin@primeagentic.ai")
OWNER_PASSWORD = ENV.get("DEMO_N8N_OWNER_PASSWORD", "Prime@123")


def api(method, path, body=None):
    req = urllib.request.Request(
        BASE + "/api/v1" + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"X-N8N-API-KEY": KEY, "Content-Type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(req, timeout=60))
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {path} -> {e.code} {e.read().decode()[:500]}")


_OPENER = None


def owner_activate(wid):
    """Activate via the owner session: the management API key may lack the
    activate scope (403) while the owner's own session can always do it."""
    global _OPENER
    import http.cookiejar
    if _OPENER is None:
        _OPENER = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        creds = {"emailOrLdapLoginId": OWNER_EMAIL, "password": OWNER_PASSWORD}
        _OPENER.open(urllib.request.Request(BASE + "/rest/login", data=json.dumps(creds).encode(),
                                            headers={"Content-Type": "application/json"}), timeout=30)
    wf = json.load(_OPENER.open(BASE + f"/rest/workflows/{wid}", timeout=30))["data"]
    req = urllib.request.Request(BASE + f"/rest/workflows/{wid}/activate", method="POST",
                                 data=json.dumps({"versionId": wf["versionId"]}).encode(),
                                 headers={"Content-Type": "application/json"})
    _OPENER.open(req, timeout=30)


def node(name, type_, ver, pos, params):
    return {"id": name.lower().replace(" ", "-"), "name": name, "type": type_,
            "typeVersion": ver, "position": list(pos), "parameters": params}


def webhook(path, method="POST"):
    return node("Webhook", "n8n-nodes-base.webhook", 2, (0, 0), {
        "httpMethod": method, "path": path, "responseMode": "responseNode"})


def code(name, js, pos):
    return node(name, "n8n-nodes-base.code", 2, pos, {"jsCode": js})


def ollama(name, pos, body_expr):
    return node(name, "n8n-nodes-base.httpRequest", 4.2, pos, {
        "method": "POST", "url": OLLAMA, "sendBody": True, "specifyBody": "json",
        "jsonBody": body_expr, "options": {"timeout": 600000}}) | {
        "retryOnFail": True, "maxTries": 4, "waitBetweenTries": 5000}


def respond(name, pos, expr="={{ $json }}"):
    return node(name, "n8n-nodes-base.respondToWebhook", 1.1, pos, {
        "respondWith": "json", "responseBody": expr})


def chain(*names):
    return {a: {"main": [[{"node": b, "type": "main", "index": 0}]]}
            for a, b in zip(names, names[1:])}


# Shared JS: parse the model's JSON answer from an Ollama /api/chat response.
PARSE = """
function parseModel(res) {
  if (res.error) throw new Error('LLM unavailable: ' + (res.error.message || res.error));
  const txt = (res.message && res.message.content) || '';
  try { return JSON.parse(txt); } catch (e) {}
  const m = txt.match(/\\{[\\s\\S]*\\}/);
  if (m) { try { return JSON.parse(m[0]); } catch (e) {} }
  return { raw: txt };
}
"""

# ---------------------------------------------------------------- 1. outreach
def wf_outreach():
    prompt = ("={{ JSON.stringify({model:'%s',stream:false,keep_alive:'60m',format:'json',options:{temperature:0.7},"
              "messages:[{role:'system',content:'You are an expert B2B SDR. Reply ONLY with JSON: "
              "{\"connection_message\":\"<LinkedIn connection note, max 280 chars>\","
              "\"follow_up_message\":\"<follow-up after they accept, max 600 chars>\"}'},"
              "{role:'user',content:'Prospect: '+$json.name+', '+$json.role+' at '+$json.company"
              "+'. Our offer: '+$json.pitch}]}) }}") % MODEL
    nodes = [
        webhook("demo-lead-outreach"),
        code("Validate Lead", """
const b = $input.first().json.body || {};
for (const f of ['name','role','company','pitch']) if (!b[f]) throw new Error('Missing field: '+f);
return [{json:{name:b.name,role:b.role,company:b.company,pitch:b.pitch}}];""", (220, 0)),
        ollama("Ollama Write Messages", (440, 0), prompt),
        code("Parse and Save Lead", PARSE + """
const lead = $('Validate Lead').first().json;
const out = parseModel($input.first().json);
const sd = $getWorkflowStaticData('global');
sd.leads = sd.leads || [];
const rec = {id: sd.leads.length+1, ...lead, connection_message: out.connection_message,
  follow_up_message: out.follow_up_message, created_at: new Date().toISOString()};
sd.leads.push(rec);
return [{json: rec}];""", (660, 0)),
        respond("Respond", (880, 0)),
    ]
    return "Demo 1 - Lead Outreach Writer (Ollama)", nodes, chain(
        "Webhook", "Validate Lead", "Ollama Write Messages", "Parse and Save Lead", "Respond")


# ------------------------------------------------------------- 2. qualifier
def wf_qualifier():
    prompt = ("={{ JSON.stringify({model:'%s',stream:false,keep_alive:'60m',format:'json',options:{temperature:0.2},"
              "messages:[{role:'system',content:'You are a B2B lead-qualification analyst. Score the lead 0-100 "
              "on budget, need, timeline and authority. Reply ONLY with JSON: "
              "{\"score\":<int>,\"tier\":\"hot|warm|cold\",\"reasons\":[\"..\",\"..\"],\"next_action\":\"..\"}'},"
              "{role:'user',content:JSON.stringify($json)}]}) }}") % MODEL
    nodes = [
        webhook("demo-lead-qualify"),
        code("Validate Lead", """
const b = $input.first().json.body || {};
if (!b.name || !b.company) throw new Error('name and company are required');
return [{json:b}];""", (220, 0)),
        ollama("Ollama Score Lead", (440, 0), prompt),
        code("Parse Score", PARSE + """
const lead = $('Validate Lead').first().json;
const o = parseModel($input.first().json);
const score = Number(o.score) || 0;
return [{json:{lead, score, tier:o.tier, reasons:o.reasons, next_action:o.next_action}}];""", (660, 0)),
        node("Hot Lead?", "n8n-nodes-base.if", 2.2, (880, 0), {
            "conditions": {"options": {"caseSensitive": True, "typeValidation": "loose", "version": 2},
                           "conditions": [{"id": "c1", "leftValue": "={{ $json.score }}",
                                           "rightValue": 70,
                                           "operator": {"type": "number", "operation": "gte"}}],
                           "combinator": "and"}}),
        code("Route to Sales Rep", """
return [{json:{...$json, routed_to:'Account Executive queue', sla:'Contact within 1 hour'}}];""", (1100, -100)),
        code("Route to Nurture", """
return [{json:{...$json, routed_to:'Marketing nurture sequence', sla:'Re-score in 14 days'}}];""", (1100, 100)),
        respond("Respond", (1320, 0)),
    ]
    conns = chain("Webhook", "Validate Lead", "Ollama Score Lead", "Parse Score", "Hot Lead?")
    conns["Hot Lead?"] = {"main": [[{"node": "Route to Sales Rep", "type": "main", "index": 0}],
                                   [{"node": "Route to Nurture", "type": "main", "index": 0}]]}
    conns["Route to Sales Rep"] = {"main": [[{"node": "Respond", "type": "main", "index": 0}]]}
    conns["Route to Nurture"] = {"main": [[{"node": "Respond", "type": "main", "index": 0}]]}
    return "Demo 2 - Lead Qualifier and Router (Ollama)", nodes, conns


# ----------------------------------------------------------- 3. sales agent
def wf_agent():
    system = ("You are Prime, a friendly sales assistant for PrimeAgenticOS, an enterprise platform for "
              "governed AI agents, workflows (n8n), RAG, and observability. Qualify the visitor: ask about "
              "team size, use case and timeline, answer product questions briefly, and offer to book a demo "
              "once they show interest. Keep replies under 80 words.")
    nodes = [
        webhook("demo-sales-agent"),
        code("Load Memory", """
const b = $input.first().json.body || {};
if (!b.message) throw new Error('message is required');
const sid = b.session_id || 'default';
const sd = $getWorkflowStaticData('global');
sd.sessions = sd.sessions || {};
const history = sd.sessions[sid] || [];
const system = %s;
const messages = [{role:'system',content:system}, ...history, {role:'user',content:b.message}];
return [{json:{sid, message:b.message, body:{model:'%s',stream:false,keep_alive:'60m',options:{temperature:0.5},messages}}}];"""
             % (json.dumps(system), MODEL), (220, 0)),
        ollama("Ollama Sales Agent", (440, 0), "={{ JSON.stringify($json.body) }}"),
        code("Save Memory and Format", """
const m = $('Load Memory').first().json;
const reply = ($input.first().json.message||{}).content || '';
const sd = $getWorkflowStaticData('global');
const h = sd.sessions[m.sid] || [];
h.push({role:'user',content:m.message},{role:'assistant',content:reply});
sd.sessions[m.sid] = h.slice(-20);
return [{json:{session_id:m.sid, reply, turns:Math.floor(h.length/2)}}];""", (660, 0)),
        respond("Respond", (880, 0)),
    ]
    return "Demo 3 - Sales AI Agent with Memory (Ollama)", nodes, chain(
        "Webhook", "Load Memory", "Ollama Sales Agent", "Save Memory and Format", "Respond")


# ------------------------------------------------------- 4. cold email campaign
def wf_campaign():
    d = ("={{ JSON.stringify({model:'%s',stream:false,keep_alive:'60m',format:'json',options:{temperature:0.6},"
         "messages:[{role:'system',content:'You are a campaign director. Reply ONLY with JSON: "
         "{\"angle\":\"..\",\"pain_points\":[\"..\",\"..\"],\"cta\":\"..\",\"sequence\":[\"email 1 goal\",\"email 2 goal\",\"email 3 goal\"]}'},"
         "{role:'user',content:'Product: '+$json.product+'. Audience: '+$json.audience+'. Tone: '+$json.tone}]}) }}") % MODEL
    w = ("={{ JSON.stringify({model:'%s',stream:false,keep_alive:'60m',format:'json',options:{temperature:0.8},"
         "messages:[{role:'system',content:'You are a senior cold-email copywriter. Follow the director plan exactly. "
         "Reply ONLY with JSON: {\"emails\":[{\"day\":1,\"subject\":\"..\",\"body\":\"..\"},{\"day\":3,\"subject\":\"..\",\"body\":\"..\"},{\"day\":7,\"subject\":\"..\",\"body\":\"..\"}]}. Each body under 90 words.'},"
         "{role:'user',content:'Brief: '+JSON.stringify($json.brief)+' Director plan: '+JSON.stringify($json.plan)}]}) }}") % MODEL
    nodes = [
        webhook("demo-cold-email"),
        code("Validate Brief", """
const b = $input.first().json.body || {};
if (!b.product || !b.audience) throw new Error('product and audience are required');
return [{json:{product:b.product,audience:b.audience,tone:b.tone||'professional, concise'}}];""", (220, 0)),
        ollama("Director Plans Campaign", (440, 0), d),
        code("Parse Plan", PARSE + """
return [{json:{brief:$('Validate Brief').first().json, plan:parseModel($input.first().json)}}];""", (660, 0)),
        ollama("Copywriter Writes Emails", (880, 0), w),
        code("Assemble Campaign", PARSE + """
const p = $('Parse Plan').first().json;
const e = parseModel($input.first().json);
return [{json:{brief:p.brief, strategy:p.plan, emails:e.emails||e}}];""", (1100, 0)),
        respond("Respond", (1320, 0)),
    ]
    return "Demo 4 - Cold Email Campaign Generator (Ollama)", nodes, chain(
        "Webhook", "Validate Brief", "Director Plans Campaign", "Parse Plan",
        "Copywriter Writes Emails", "Assemble Campaign", "Respond")


def main():
    existing = {w["name"]: w["id"] for w in api("GET", "/workflows?limit=250")["data"]}
    for build in (wf_outreach, wf_qualifier, wf_agent, wf_campaign):
        name, nodes, conns = build()
        body = {"name": name, "nodes": nodes, "connections": conns, "settings": {"executionOrder": "v1"}}
        if name in existing:
            wid = existing[name]
            try:
                api("POST", f"/workflows/{wid}/deactivate")
            except SystemExit:
                pass
            api("PUT", f"/workflows/{wid}", body)
        else:
            wid = api("POST", "/workflows", body)["id"]
        try:
            api("POST", f"/workflows/{wid}/activate")
        except SystemExit:
            owner_activate(wid)
        print(f"{wid}  active  {name}")


if __name__ == "__main__":
    main()
