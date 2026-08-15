"""A receiving endpoint for testing outgoing webhooks.

Accepts a POST, verifies the HMAC signature the platform sends, and prints what
arrived. Pass the webhook's shared secret to make the verification meaningful;
without one it accepts anything and says so, which is useful for seeing the
payload but proves nothing about the signature.

    python devtools/webhook_receiver.py                    # binds 127.0.0.1:9200
    python devtools/webhook_receiver.py 9200 <secret>      # and verifies signatures

Then create an outgoing webhook in the Integration Hub pointing at
`http://127.0.0.1:9200/hook` and press Test. Reveal the webhook's secret in the
console and pass it here to see the signature verify.

Send `?fail=1` in the URL to make it answer 500, which is how to watch the retry
policy and the failure tracking do their job.
"""

import hashlib
import hmac
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

SIGNATURE_HEADER = "X-PrimeAgentic-Signature"
TOLERANCE_SECONDS = 300

SECRET = ""
ATTEMPTS = {"count": 0}


def verify(body: str, header: str) -> tuple[bool, str]:
    if not SECRET:
        return True, "not verified (no secret supplied)"
    timestamp = digest = ""
    for part in (header or "").split(","):
        key, _, value = part.strip().partition("=")
        if key == "t":
            timestamp = value
        elif key == "v1":
            digest = value
    if not (timestamp and digest):
        return False, "missing or malformed signature header"
    try:
        age = abs(time.time() - int(timestamp))
    except ValueError:
        return False, "signature timestamp is not a number"
    if age > TOLERANCE_SECONDS:
        return False, f"signature is {int(age)}s old, outside the {TOLERANCE_SECONDS}s window"
    expected = hmac.new(
        SECRET.encode(), f"{timestamp}.{body}".encode(), hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(expected, digest):
        return False, "signature did not verify"
    return True, "signature verified"


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):  # noqa: N802 - BaseHTTPRequestHandler's naming
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length).decode("utf-8", errors="replace")
        ATTEMPTS["count"] += 1

        ok, reason = verify(body, self.headers.get(SIGNATURE_HEADER, ""))
        should_fail = "fail=1" in (self.path or "")

        print(f"\n--- delivery #{ATTEMPTS['count']} ---")
        print(f"  event      {self.headers.get('X-PrimeAgentic-Event', '(none)')}")
        print(f"  delivery   {self.headers.get('X-PrimeAgentic-Delivery', '(none)')}")
        print(f"  signature  {'OK' if ok else 'REJECTED'} — {reason}")
        try:
            print(f"  body       {json.dumps(json.loads(body), indent=2)[:400]}")
        except ValueError:
            print(f"  body       {body[:400]}")

        if not ok:
            self._send(401, {"error": reason})
        elif should_fail:
            print("  answering 500 on purpose (fail=1)")
            self._send(500, {"error": "deliberate failure"})
        else:
            self._send(200, {"received": True})

    def _send(self, status: int, body: dict):
        payload = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *args):
        """Silence the default access log; the handler prints a fuller record."""


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 9200
    SECRET = sys.argv[2] if len(sys.argv) > 2 else ""
    print(f"Webhook receiver on http://127.0.0.1:{port}/hook")
    print(f"  signature verification: {'ON' if SECRET else 'OFF (pass the secret to enable)'}")
    print(f"  add ?fail=1 to the URL to answer 500 and exercise the retry policy\n")
    HTTPServer(("127.0.0.1", port), Handler).serve_forever()
