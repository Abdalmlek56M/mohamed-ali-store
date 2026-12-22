"""Exercise the deployed nginx include with loopback-only, synthetic upstreams. No store connection."""
from http.client import HTTPConnection
import json
from pathlib import Path
from subprocess import check_output, run
from tempfile import TemporaryDirectory
import time
import unittest

SNIPPET = Path(__file__).resolve().parents[2] / "deploy/nginx/mas-private-beta.conf"
CONFIG = """
include /etc/nginx/mas-traffic-zones.conf;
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
    include /etc/nginx/mas-traffic-policy.conf;
    include /etc/nginx/private-beta.conf;
}
server {
    listen 8081;
    location / { return 200 "neighbor"; }
}
"""


class PrivateBeta(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        config = Path(tmp.name) / "default.conf"
        config.write_text(CONFIG, encoding="utf-8")
        for name in ("mas-traffic-zones.conf", "mas-traffic-policy.conf"):
            source = (SNIPPET.parent / name).read_text(encoding="utf8")
            # Only the fixture's sign-in allowance is lowered to make rejection deterministic with three calls.
            source = source.replace("zone=mas_login:1m rate=3r/s", "zone=mas_login:1m rate=1r/s")
            source = source.replace("zone=mas_login burst=10", "zone=mas_login burst=1")
            (config.parent / name).write_text(source, encoding="utf8")
        container = check_output(["docker", "run", "--rm", "-d", "-p", "127.0.0.1::8080", "-p", "127.0.0.1::8081",
                                  "-v", f"{SNIPPET}:/etc/nginx/private-beta.conf:ro",
                                  "-v", f"{config.parent / 'mas-traffic-zones.conf'}:/etc/nginx/mas-traffic-zones.conf:ro",
                                  "-v", f"{config.parent / 'mas-traffic-policy.conf'}:/etc/nginx/mas-traffic-policy.conf:ro",
                                  "-v", f"{config}:/etc/nginx/conf.d/default.conf:ro",
                                  "nginx:alpine"], text=True).strip()
        cls.addClassCleanup(run, ["docker", "stop", container], stdout=-1, check=True)
        cls.container = container
        cls.neighbor = int(check_output(["docker", "port", container, "8081"], text=True).split(":")[-1])
        cls.port = int(check_output(["docker", "port", container, "8080"], text=True).split(":")[-1])
        for _ in range(40):
            try:
                cls.request("/health")
                return
            except OSError:
                time.sleep(.25)
        raise RuntimeError("nginx did not start")

    @classmethod
    def request(cls, path, method="GET", session=None, port=None):
        conn = HTTPConnection("127.0.0.1", port or cls.port, timeout=3)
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
        for action in ["email-code/request", "email-code/verify"]:
            self.assertEqual(self.request("/api/v1/identity/" + action, "POST")[0], 200)
        self.assertEqual(self.request("/api/v1/identity/sessions/current", "DELETE")[0], 200)

    def test_rate_recovery_log_privacy_and_neighbor_isolation(self):
        time.sleep(2.1)
        path = "/api/v1/identity/google?example=synthetic-marker"
        result = [self.request(path, "POST")[0] for _ in range(3)]
        self.assertEqual(result, [200, 200, 429])
        self.assertEqual(self.request(path, port=self.neighbor)[2], "neighbor")
        self.assertEqual(self.request("/ar/beta")[0], 200)
        self.assertEqual(self.request("/api/v1/catalog/media/sample", session="fixture-approved")[0], 200)
        time.sleep(1.3)
        self.assertEqual(self.request(path, "POST")[0], 200)
        raw = check_output(["docker", "exec", self.container, "cat", "/var/log/nginx/mas.access.log"], text=True)
        for marker in ("synthetic-marker", "fixture-approved", "/api/", "Session=", "127.0.0.1"):
            self.assertNotIn(marker, raw)
        records = [json.loads(line) for line in raw.splitlines()]
        self.assertTrue(any(item["route"] == "media" for item in records))
        self.assertTrue(any(item["route"] == "login" and item["rate"] == "REJECTED" and
                            item["status"] == 429 for item in records))


if __name__ == "__main__":
    unittest.main()
