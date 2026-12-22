"""Exercise the deployed nginx include with loopback-only, synthetic upstreams. No store connection."""
from http.client import HTTPConnection
from pathlib import Path
from subprocess import check_output, run
from tempfile import TemporaryDirectory
import time
import unittest

SNIPPET = Path(__file__).resolve().parents[2] / "deploy/nginx/mas-private-beta.conf"
CONFIG = """
upstream mas_api { server 127.0.0.1:8001; }
upstream mas_web { server 127.0.0.1:8002; }
server {
    listen 8001;
    location = /internal/beta-access {
        if ($request_method != GET) { return 405; }
        if ($http_cookie ~ "Session=fixture-approved$") { return 204; }
        return 403;
    }
    location / { return 200 "api $request_method $uri"; }
}
server {
    listen 8002;
    add_header Cache-Control "public, max-age=600";
    location / { return 200 "web $uri"; }
}
server {
    listen 8080;
    include /etc/nginx/private-beta.conf;
}
"""


class PrivateBeta(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        config = Path(tmp.name) / "default.conf"
        config.write_text(CONFIG, encoding="utf-8")
        container = check_output(["docker", "run", "--rm", "-d", "-p", "127.0.0.1::8080",
                                  "-v", f"{SNIPPET}:/etc/nginx/private-beta.conf:ro",
                                  "-v", f"{config}:/etc/nginx/conf.d/default.conf:ro",
                                  "nginx:alpine"], text=True).strip()
        cls.addClassCleanup(run, ["docker", "stop", container], stdout=-1, check=True)
        cls.port = int(check_output(["docker", "port", container, "8080"], text=True).split(":")[-1])
        for _ in range(40):
            try:
                cls.request("/health")
                return
            except OSError:
                time.sleep(.25)
        raise RuntimeError("nginx did not start")

    @classmethod
    def request(cls, path, method="GET", session=None):
        conn = HTTPConnection("127.0.0.1", cls.port, timeout=3)
        try:
            headers = {"Cookie": f"mas_locale=en; __Host-HardwareStore.Session={session}"} if session else {}
            conn.request(method, path, b"{}" if method == "POST" else None, headers)
            res = conn.getresponse()
            return res.status, res.headers, res.read().decode()
        finally:
            conn.close()

    def test_only_invited_sessions_reach_store_and_orders(self):
        for session in (None, "fixture-other"):
            for path, target in [("/", "/beta"), ("/ar/products", "/ar/beta"), ("/admin", "/beta"),
                                 ("/ar", "/ar/beta"), ("/sitemap.xml", "/beta")]:
                status, headers, body = self.request(path, session=session)
                self.assertEqual((status, headers["Location"]), (302, target))
                self.assertNotIn("web ", body)
            self.assertEqual(self.request("/api/v1/store/items", session=session)[0], 403)
            self.assertEqual(self.request("/api/v1/orders", "POST", session)[0], 403)
        self.assertEqual(self.request("/ar", session="fixture-approved")[2], "web /ar")
        self.assertEqual(self.request("/api/v1/orders", "POST", "fixture-approved")[2], "api POST /api/v1/orders")

    def test_public_entries_and_cache(self):
        for path in ["/ar/beta", "/beta", "/_next/static/chunks/app.js", "/api/v1/identity/antiforgery",
                     "/api/v1/identity/me", "/health", "/robots.txt"]:
            status, headers, _ = self.request(path)
            self.assertEqual(status, 200, path)
            self.assertEqual(headers.get_all("Cache-Control"), ["private, no-store"])
            self.assertIn("noindex", headers["X-Robots-Tag"])
        for action in ["email-code/request", "email-code/verify", "google"]:
            self.assertEqual(self.request("/api/v1/identity/" + action, "POST")[0], 200)
        self.assertEqual(self.request("/api/v1/identity/sessions/current", "DELETE")[0], 200)


if __name__ == "__main__":
    unittest.main()
