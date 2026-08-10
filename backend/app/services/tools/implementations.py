"""Actual tool bodies. These perform real work — no canned responses.

Tools that need infrastructure we do not have (SAP, SMTP, Slack) report
`configured=False` with the exact setting required, rather than returning a
fabricated success. A tool that pretends to have sent an email is a liability.
"""

import ast
import io
import operator
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings

# ---------------------------------------------------------------------------
# Calculator — real arithmetic via AST, never eval()
# ---------------------------------------------------------------------------

_BIN_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_UNARY_OPS = {ast.UAdd: operator.pos, ast.USub: operator.neg}


def _eval_node(node: ast.AST) -> float:
    """Walk a parsed expression, permitting only arithmetic."""
    if isinstance(node, ast.Constant):
        if isinstance(node.value, (int, float)):
            return node.value
        raise ValueError(f"Only numbers are allowed, got {type(node.value).__name__}")
    if isinstance(node, ast.BinOp):
        op = _BIN_OPS.get(type(node.op))
        if not op:
            raise ValueError(f"Operator {type(node.op).__name__} is not permitted")
        return op(_eval_node(node.left), _eval_node(node.right))
    if isinstance(node, ast.UnaryOp):
        op = _UNARY_OPS.get(type(node.op))
        if not op:
            raise ValueError("Only + and - unary operators are permitted")
        return op(_eval_node(node.operand))
    raise ValueError(f"Expression element {type(node).__name__} is not permitted")


def calculator(*, expression: str, **_: Any) -> dict:
    """Evaluate an arithmetic expression. Uses an AST walk, so `__import__`
    and any other Python construct is rejected rather than executed."""
    cleaned = expression.strip().rstrip("=")
    if len(cleaned) > 500:
        raise ValueError("Expression is too long")
    tree = ast.parse(cleaned, mode="eval")
    result = _eval_node(tree.body)
    return {"expression": cleaned, "result": result}


# ---------------------------------------------------------------------------
# SQL — real queries, read-only
# ---------------------------------------------------------------------------

_FORBIDDEN_SQL = re.compile(
    r"\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|attach|pragma)\b",
    re.IGNORECASE,
)


def sql_query(*, query: str, db: Session, **_: Any) -> dict:
    """Run a read-only SELECT against the application database."""
    stripped = query.strip().rstrip(";")
    if not stripped.lower().startswith(("select", "with")):
        raise ValueError("Only SELECT (or WITH … SELECT) statements are allowed")
    if _FORBIDDEN_SQL.search(stripped):
        raise ValueError("Write and schema statements are not permitted")

    rows = db.execute(text(f"SELECT * FROM ({stripped}) AS sub LIMIT 50")).mappings().all()
    return {
        "query": stripped,
        "rowCount": len(rows),
        "rows": [dict(r) for r in rows],
    }


# ---------------------------------------------------------------------------
# REST client — real HTTP
# ---------------------------------------------------------------------------


def rest_client(
    *,
    url: str,
    method: str = "GET",
    body: dict | None = None,
    headers: dict | None = None,
    **_: Any,
) -> dict:
    """Make a real HTTP request and return the (truncated) response."""
    if not url.lower().startswith(("http://", "https://")):
        raise ValueError("URL must start with http:// or https://")

    with httpx.Client(timeout=20, follow_redirects=True) as client:
        response = client.request(
            method.upper(), url, json=body, headers=headers or {}
        )

    try:
        payload: Any = response.json()
    except ValueError:
        payload = response.text[:2000]

    return {
        "url": str(response.url),
        "method": method.upper(),
        "status": response.status_code,
        "elapsedMs": int(response.elapsed.total_seconds() * 1000),
        "body": payload,
    }


# ---------------------------------------------------------------------------
# Web browser — real fetch + text extraction
# ---------------------------------------------------------------------------

_TAG = re.compile(r"<[^>]+>")
_SCRIPT_STYLE = re.compile(r"<(script|style)\b.*?</\1>", re.IGNORECASE | re.DOTALL)
_WS = re.compile(r"\s+")


def web_browser(*, url: str, **_: Any) -> dict:
    """Fetch a page and reduce it to readable text."""
    if not url.lower().startswith(("http://", "https://")):
        url = f"https://{url}"

    with httpx.Client(
        timeout=25,
        follow_redirects=True,
        headers={"User-Agent": "PrimeAgenticOS/0.1 (+https://primeagentic.ai)"},
    ) as client:
        response = client.get(url)
        response.raise_for_status()
        html = response.text

    title_match = re.search(r"<title[^>]*>(.*?)</title>", html, re.IGNORECASE | re.DOTALL)
    body = _SCRIPT_STYLE.sub(" ", html)
    body = _TAG.sub(" ", body)
    body = _WS.sub(" ", body).strip()

    return {
        "url": str(response.url),
        "status": response.status_code,
        "title": (title_match.group(1).strip() if title_match else ""),
        "characters": len(body),
        "text": body[:4000],
    }


# ---------------------------------------------------------------------------
# Document parser — real PDF / DOCX / text extraction
# ---------------------------------------------------------------------------


def document_parser(*, path: str = "", content: str = "", **_: Any) -> dict:
    """Extract text from a PDF, DOCX or plain-text file (or inline content)."""
    if content and not path:
        text_out = content
        source = "inline"
        pages = 1
    else:
        target = Path(path)
        if not target.exists():
            raise ValueError(f"File not found: {path}")

        suffix = target.suffix.lower()
        source = target.name

        if suffix == ".pdf":
            try:
                from pypdf import PdfReader
            except ImportError as exc:
                raise ValueError("pypdf is not installed — run pip install pypdf") from exc
            reader = PdfReader(str(target))
            pages = len(reader.pages)
            text_out = "\n".join((page.extract_text() or "") for page in reader.pages)
        elif suffix == ".docx":
            try:
                import docx
            except ImportError as exc:
                raise ValueError(
                    "python-docx is not installed — run pip install python-docx"
                ) from exc
            document = docx.Document(str(target))
            pages = 1
            text_out = "\n".join(p.text for p in document.paragraphs)
        else:
            pages = 1
            text_out = target.read_text(encoding="utf-8", errors="replace")

    words = len(text_out.split())
    return {
        "source": source,
        "pages": pages,
        "characters": len(text_out),
        "words": words,
        "text": text_out[:4000],
    }


# ---------------------------------------------------------------------------
# Python sandbox — real execution, bounded
# ---------------------------------------------------------------------------


def python_sandbox(*, code: str, timeout: int = 10, **_: Any) -> dict:
    """
    Execute Python in a separate process with a hard timeout.

    `-I` runs isolated (ignores env vars and the user site directory) and the
    process is killed on timeout, which stops the common footguns: a runaway
    loop, or code reading the parent's environment. It is NOT a security
    boundary against hostile code — a production deployment must run this in a
    container with no network and a read-only filesystem (gVisor, Firecracker
    or equivalent). Documented rather than implied.
    """
    if len(code) > 20_000:
        raise ValueError("Code payload is too large")

    with tempfile.TemporaryDirectory() as workdir:
        script = Path(workdir) / "snippet.py"
        script.write_text(code, encoding="utf-8")

        try:
            completed = subprocess.run(  # noqa: S603 - explicit interpreter, no shell
                [sys.executable, "-I", str(script)],
                capture_output=True,
                text=True,
                timeout=min(max(timeout, 1), 30),
                cwd=workdir,
                shell=False,
            )
        except subprocess.TimeoutExpired:
            return {
                "exitCode": -1,
                "stdout": "",
                "stderr": f"Execution exceeded {timeout}s and was terminated.",
                "timedOut": True,
            }

    return {
        "exitCode": completed.returncode,
        "stdout": completed.stdout[:4000],
        "stderr": completed.stderr[:2000],
        "timedOut": False,
    }


# ---------------------------------------------------------------------------
# Integrations that require credentials we do not have
# ---------------------------------------------------------------------------


def _unconfigured(tool: str, settings_needed: str) -> dict:
    raise ValueError(
        f"{tool} is not configured. Set {settings_needed} in backend/.env to enable it. "
        "This tool reports unconfigured rather than simulating a result."
    )


def vector_search(*, query: str, limit: int = 5, db: Session, **_: Any) -> dict:
    """Real semantic search over the platform's memory store."""
    # Imported lazily: memory_service pulls in the vector store and LLM client,
    # which do not need to load for tools that never touch them.
    from app.services.memory_service import memory_service

    results = memory_service.search(db, query, None, max(1, min(limit, 20)))
    return {
        "query": query,
        "matches": len(results),
        "results": [
            {
                "score": r["score"],
                "kind": r["entry"].kind,
                "source": r["entry"].source,
                "content": r["entry"].content,
            }
            for r in results
        ],
    }


def email_dispatch(**_: Any) -> dict:
    return _unconfigured("Email Dispatch", "SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD")


def slack_notify(**_: Any) -> dict:
    return _unconfigured("Slack Notify", "SLACK_BOT_TOKEN")


def sap_connector(**_: Any) -> dict:
    return _unconfigured("SAP Connector", "SAP_BASE_URL, SAP_CLIENT, SAP_USER, SAP_PASSWORD")
