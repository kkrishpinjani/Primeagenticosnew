"""Build the Sales & Marketing n8n template catalogue.

Usage:  python backend/devtools/build_n8n_template_catalog.py <dir> [<dir> ...]

Each <dir> is walked recursively for n8n workflow exports (*.json). Valid,
de-duplicated workflows that look like sales or marketing automations are
sanitised and written to `backend/app/data/n8n_templates/`:

    index.json            one metadata record per template (what the UI lists)
    workflows/<id>.json   the importable workflow body (nodes/connections/settings)

Sanitising: pinned data, static data, ids and credential *values/ids* are
removed — a template never carries someone else's secrets, and n8n would reject
credential ids that do not exist on this instance anyway. Required credential
*types* are kept in the index so the UI can tell the user what to connect.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "app" / "data" / "n8n_templates"

# Dedicated sales / CRM / prospecting nodes.
SALES_NODES = {
    "hubspot", "salesforce", "pipedrive", "zohoCrm", "copper", "freshworksCrm", "agileCrm",
    "activeCampaign", "keap", "highLevel", "apollo", "lemlist", "clearbit", "hunter",
    "calendly", "close", "affinity", "dropcontact", "phantombuster", "pipedrive",
}
# Dedicated marketing / social / email / content nodes.
MARKETING_NODES = {
    "mailchimp", "sendGrid", "mailgun", "mailerLite", "convertKit", "brevo", "twitter",
    "facebookGraphApi", "linkedIn", "googleAnalytics", "buffer", "googleAds", "facebookLeadAds",
    "reddit", "medium", "ghost", "klaviyo", "bannerbear", "wordpress", "youTube", "instagram",
}
SALES_RE = re.compile(
    r"\b(sales|leads?|crm|prospect\w*|outreach|cold[ -]email|pipeline|proposal|quote|upsell|"
    r"lead[ -]?gen\w*|b2b|enrich\w*|deal|hubspot|salesforce|pipedrive|apollo|lemlist)\b", re.I)
MARKETING_RE = re.compile(
    r"\b(marketing|seo|social media|newsletter|campaign|linkedin|twitter|instagram|facebook|tiktok|"
    r"youtube|blog|keyword|backlink|content (creation|calendar|repurpos\w*)|hashtag|influencer|"
    r"copywriting|ad copy|ads|mailchimp)\b", re.I)

# Sub-category tags: (tag, name regex, node-name set)
TAGS = [
    ("Lead generation", r"lead|prospect|scrap|apollo|enrich|b2b", {"apollo", "hunter", "clearbit", "dropcontact", "phantombuster"}),
    ("CRM sync", r"crm|sync|contact|deal|pipeline", {"hubspot", "salesforce", "pipedrive", "zohoCrm", "highLevel", "copper", "freshworksCrm", "close"}),
    ("Outreach & email", r"outreach|cold|follow[- ]?up|email|newsletter|campaign", {"lemlist", "sendGrid", "mailchimp", "mailgun", "mailerLite", "brevo", "activeCampaign", "klaviyo"}),
    ("Social media", r"social|linkedin|twitter|instagram|facebook|tiktok|youtube|reddit|post", {"twitter", "linkedIn", "facebookGraphApi", "instagram", "youTube", "reddit", "buffer"}),
    ("Content & SEO", r"seo|blog|content|keyword|article|wordpress|ghost|copy", {"wordpress", "ghost", "medium"}),
    ("Analytics & ads", r"analytic|ads\b|report|performance|attribution", {"googleAnalytics", "googleAds", "facebookLeadAds"}),
    ("Meetings & booking", r"meeting|booking|calendly|appointment|demo", {"calendly"}),
]


def short_type(t: str) -> str:
    return t.split(".")[-1]


def pretty_name(raw: str) -> str:
    name = re.sub(r"^\d{3,5}[_-]", "", raw)  # "0295_Webhook_..." -> "Webhook_..."
    name = re.sub(r"[_]+", " ", name).strip()
    name = re.sub(r"\s+", " ", name)
    return name or raw


def description_from(workflow: dict) -> str:
    """First meaningful sticky note, stripped of markdown noise."""
    for node in workflow.get("nodes", []):
        if short_type(node.get("type", "")) == "stickyNote":
            text = str((node.get("parameters") or {}).get("content", ""))
            text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", text)
            text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
            text = re.sub(r"[#*_`>]+", "", text)
            text = re.sub(r"\s+", " ", text).strip()
            if len(text) >= 40:
                return text[:280] + ("…" if len(text) > 280 else "")
    return ""


def trigger_kind(types: set[str]) -> str:
    if types & {"webhook"}: return "Webhook"
    if types & {"scheduleTrigger", "cron", "interval"}: return "Schedule"
    if types & {"formTrigger"}: return "Form"
    if types & {"manualTrigger"}: return "Manual"
    if any(t.endswith("Trigger") for t in types): return "App event"
    if any("chatTrigger" in t for t in types): return "Chat"
    return "Manual"


# Node keys n8n's public API accepts on create; anything else is rejected with 400.
NODE_KEYS = {
    "id", "name", "type", "typeVersion", "position", "parameters", "disabled", "notes", "notesInFlow",
    "executeOnce", "alwaysOutputData", "retryOnFail", "maxTries", "waitBetweenTries", "continueOnFail", "onError",
}


def sanitise(workflow: dict) -> dict:
    nodes = []
    for i, n in enumerate(n for n in workflow["nodes"] if isinstance(n, dict)):
        n = {k: v for k, v in n.items() if k in NODE_KEYS}
        n.setdefault("type", "n8n-nodes-base.noOp")
        n.setdefault("name", f"Node {i + 1}")
        n.setdefault("id", hashlib.md5(f"{i}{n['name']}".encode()).hexdigest()[:16])
        n.setdefault("typeVersion", 1)
        n.setdefault("parameters", {})
        pos = n.get("position")
        if not (isinstance(pos, list) and len(pos) == 2 and all(isinstance(x, (int, float)) for x in pos)):
            n["position"] = [240 * (i % 8), 160 * (i // 8)]
        # Coerce the few fields n8n type-checks strictly.
        for k in ("notes",):
            if k in n and not isinstance(n[k], str):
                n[k] = str(n[k])
        for k in ("disabled", "notesInFlow", "executeOnce", "alwaysOutputData", "retryOnFail", "continueOnFail"):
            if k in n and not isinstance(n[k], bool):
                n[k] = str(n[k]).lower() in ("true", "1")
        for k in ("maxTries", "waitBetweenTries"):
            if k in n and not isinstance(n[k], (int, float)):
                try:
                    n[k] = int(n[k])
                except (TypeError, ValueError):
                    del n[k]
        if not isinstance(n["typeVersion"], (int, float)) or isinstance(n["typeVersion"], bool):
            try:
                n["typeVersion"] = float(n["typeVersion"])
            except (TypeError, ValueError):
                n["typeVersion"] = 1
        if not isinstance(n["parameters"], dict):
            n["parameters"] = {}
        nodes.append(n)
    # Node names must be unique and connections may only reference real nodes.
    seen_names: set[str] = set()
    for n in nodes:
        base, k = str(n["name"]), 2
        name = base
        while name in seen_names:
            name, k = f"{base} {k}", k + 1
        n["name"] = name
        seen_names.add(name)
    names = {n["name"] for n in nodes}
    connections: dict = {}
    for src, outs in (workflow.get("connections") or {}).items():
        if src not in names or not isinstance(outs, dict):
            continue
        fixed: dict = {}
        for kind, branches in outs.items():
            if not isinstance(branches, list):
                continue
            fixed[kind] = [
                [
                    {"node": c["node"], "type": c.get("type") or "main", "index": c["index"] if isinstance(c.get("index"), int) else 0}
                    for c in (b or [])
                    if isinstance(c, dict) and c.get("node") in names
                ]
                for b in branches
            ]
        connections[src] = fixed
    settings = workflow.get("settings") or {}
    keep = {k: settings[k] for k in ("executionOrder",) if k in settings}
    return {"nodes": nodes, "connections": connections, "settings": keep}


def classify(name: str, types: set[str]) -> str | None:
    sales = bool(SALES_RE.search(name)) or bool(types & SALES_NODES)
    mkt = bool(MARKETING_RE.search(name)) or bool(types & MARKETING_NODES)
    if sales and mkt: return "both"
    if sales: return "sales"
    if mkt: return "marketing"
    return None


def main(roots: list[str]) -> None:
    seen: dict[str, dict] = {}
    name_keys: set[tuple] = set()
    scanned = 0
    for root in roots:
        for dp, _, files in os.walk(root):
            for f in files:
                if not f.lower().endswith(".json"):
                    continue
                scanned += 1
                try:
                    wf = json.loads(Path(dp, f).read_bytes().decode("utf-8-sig"))
                except Exception:
                    continue
                if not (isinstance(wf, dict) and isinstance(wf.get("nodes"), list) and wf["nodes"] and "connections" in wf):
                    continue
                nodes = [n for n in wf["nodes"] if isinstance(n, dict)]
                sig = hashlib.sha1(json.dumps([(n.get("type"), n.get("name"), n.get("parameters")) for n in nodes],
                                              sort_keys=True, default=str).encode()).hexdigest()
                if sig in seen:
                    continue
                types = {short_type(n.get("type", "")) for n in nodes}
                raw_name = str(wf.get("name") or Path(f).stem)
                category = classify(raw_name, types)
                if not category:
                    continue
                nkey = (raw_name.lower().strip(), tuple(sorted(types)), len(nodes))
                if nkey in name_keys:
                    continue
                name_keys.add(nkey)
                seen[sig] = {"wf": wf, "name": raw_name, "types": types, "category": category}

    (OUT / "workflows").mkdir(parents=True, exist_ok=True)
    for old in (OUT / "workflows").glob("*.json"):
        old.unlink()

    index = []
    for sig, item in seen.items():
        wf, types, raw_name = item["wf"], item["types"], item["name"]
        tid = sig[:12]
        creds = sorted({c for n in wf["nodes"] if isinstance(n, dict) for c in (n.get("credentials") or {})})
        full_types = sorted({n.get("type", "") for n in wf["nodes"] if isinstance(n, dict)})
        integrations = sorted(
            short_type(t) for t in full_types
            if "langchain" not in t and short_type(t) not in {"stickyNote", "set", "if", "code", "merge", "noOp", "wait", "filter", "switch", "aggregate",
                         "splitOut", "splitInBatches", "httpRequest", "manualTrigger", "scheduleTrigger", "webhook",
                         "respondToWebhook", "formTrigger", "function", "functionItem", "itemLists", "limit",
                         "sort", "removeDuplicates", "dateTime", "summarize", "executeWorkflow", "executeWorkflowTrigger"}
        )
        name = pretty_name(raw_name)[:120].strip() or "Untitled template"
        tags = [tag for tag, rx, nodes in TAGS if re.search(rx, name, re.I) or (types & nodes)]
        ai = any("langchain" in t for t in full_types)
        record = {
            "id": tid,
            "name": name,
            "description": description_from(wf),
            "category": item["category"],
            "tags": tags or (["Lead generation"] if item["category"] == "sales" else ["Content & SEO"]),
            "integrations": integrations[:12],
            "credentials": creds,
            "trigger": trigger_kind(types | {t for t in types}),
            "nodeCount": len([n for n in wf["nodes"] if short_type(n.get("type", "")) != "stickyNote"]),
            "ai": ai,
        }
        index.append(record)
        (OUT / "workflows" / f"{tid}.json").write_text(json.dumps(sanitise(wf), separators=(",", ":")), encoding="utf-8")

    index.sort(key=lambda r: (r["category"], r["name"].lower()))
    (OUT / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    cats = Counter(r["category"] for r in index)
    print(f"scanned {scanned} json files -> {len(index)} templates {dict(cats)}")
    print("AI-powered:", sum(r["ai"] for r in index), "| with description:", sum(bool(r["description"]) for r in index))
    print("top integrations:", Counter(i for r in index for i in r["integrations"]).most_common(10))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1:])
