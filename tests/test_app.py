"""Automated test suite for Year-in-Review Analyst.

Covers static asset integrity, security headers, API proxy validation,
and JS module structure/privacy invariants.
"""

from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import re
import threading
import unittest
import urllib.error
import urllib.request

from server import AppHandler

ROOT = Path(__file__).resolve().parent.parent


class TestStaticAndSecurity(unittest.TestCase):
    """Verify repository structure, security hygiene, and accessibility basics."""

    def test_required_files_exist(self) -> None:
        expected = [
            "index.html",
            "styles.css",
            "app.js",
            "server.py",
            "package.json",
            "vercel.json",
            "README.md",
            "PROJECT_SUMMARY.md",
            "api/gemini.js",
            "src/config.js",
            "src/facts.js",
            "src/verify.js",
            "src/parsers.js",
            "src/privacy.js",
            "src/coverage.js",
            "src/validate.js",
            "src/demo-results.js",
            "src/samples.js",
            "src/gemini.js",
        ]
        for rel in expected:
            self.assertTrue((ROOT / rel).is_file(), f"Missing required file: {rel}")

    def test_no_unsafe_innerhtml_or_hardcoded_keys(self) -> None:
        js_files = [ROOT / "app.js", *(ROOT / "src").glob("*.js")]
        key_pattern = re.compile(r"AIza[0-9A-Za-z_-]{20,}")
        for js_file in js_files:
            content = js_file.read_text(encoding="utf-8")
            self.assertNotIn(
                ".innerHTML",
                content,
                f"Unsafe innerHTML usage found in {js_file.name}",
            )
            self.assertIsNone(
                key_pattern.search(content),
                f"Potential hardcoded API key found in {js_file.name}",
            )

    def test_accessibility_landmarks_present(self) -> None:
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        for marker in ['role="banner"', 'id="main-content"', 'role="tablist"', "skip-link", "aria-live"]:
            self.assertIn(marker, html, f"Missing accessibility marker: {marker}")


class TestServerEndpoints(unittest.TestCase):
    """Verify live HTTP server responses, security headers, and proxy guards."""

    @classmethod
    def setUpClass(cls) -> None:
        handler = partial(AppHandler, directory=str(ROOT))
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()

    def test_index_served_with_security_headers(self) -> None:
        url = f"http://127.0.0.1:{self.port}/index.html"
        with urllib.request.urlopen(url, timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")
            self.assertEqual(resp.headers.get("X-Frame-Options"), "DENY")
            self.assertEqual(resp.headers.get("Referrer-Policy"), "no-referrer")
            body = resp.read().decode("utf-8")
            self.assertIn("Year-in-Review Analyst", body)

    def test_api_gemini_without_server_key_returns_501(self) -> None:
        url = f"http://127.0.0.1:{self.port}/api/gemini"
        req = urllib.request.Request(
            url,
            data=json.dumps({"contents": []}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req, timeout=5)
        self.assertEqual(ctx.exception.code, 501)

    def test_unknown_post_route_returns_404(self) -> None:
        url = f"http://127.0.0.1:{self.port}/api/unknown"
        req = urllib.request.Request(url, data=b"{}", method="POST")
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req, timeout=5)
        self.assertEqual(ctx.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
