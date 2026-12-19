"""Lightweight Python HTTP server for Year-in-Review Analyst.

Serves static assets with security headers and optionally proxies
POST /api/gemini when GEMINI_API_KEY is configured in the environment.
"""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import urllib.error
import urllib.request

ROOT_DIR = Path(__file__).resolve().parent
GEMINI_MODEL = "gemini-2.5-flash"
GEMINI_URL = (
    f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
)
MAX_BODY_BYTES = 1_000_000


class AppHandler(SimpleHTTPRequestHandler):
    """Static file handler with security headers and optional Gemini proxy."""

    def end_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        super().end_headers()

    def do_POST(self) -> None:
        if self.path != "/api/gemini":
            self.send_error(404, "Not Found")
            return

        override_key = (self.headers.get("x-gemini-api-key") or "").strip()
        api_key = override_key or os.environ.get("GEMINI_API_KEY", "").strip()
        if not api_key:
            self._send_json(
                501,
                {"error": "Server GEMINI_API_KEY is not set; provide a key in the UI."},
            )
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length"})
            return

        if length <= 0 or length > MAX_BODY_BYTES:
            self._send_json(400, {"error": "Request body size out of bounds"})
            return

        raw_body = self.rfile.read(length)
        req = urllib.request.Request(
            GEMINI_URL,
            data=raw_body,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
            method="POST",
        )

        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                resp_body = resp.read()
                self.send_response(resp.status)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(resp_body)
        except urllib.error.HTTPError as exc:
            err_body = exc.read() or b'{"error":"Upstream Gemini error"}'
            self.send_response(exc.code)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(err_body)
        except Exception as exc:
            self._send_json(502, {"error": f"Proxy error: {exc}"})

    def _send_json(self, status: int, payload: dict) -> None:
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(data)


def run_server(host: str = "127.0.0.1", port: int = 8000) -> None:
    """Start the local development server."""
    handler = partial(AppHandler, directory=str(ROOT_DIR))
    server = ThreadingHTTPServer((host, port), handler)
    print(f"Serving Year-in-Review Analyst at http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    port_num = int(os.environ.get("PORT", "8000"))
    run_server(port=port_num)
