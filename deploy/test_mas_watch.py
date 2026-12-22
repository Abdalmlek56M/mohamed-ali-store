"""Offline checks with synthetic log lines only. Run python -B deploy/test_mas_watch.py."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from types import SimpleNamespace


spec = importlib.util.spec_from_file_location("watch", Path(__file__).with_name("mas-watch.py"))
watch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(watch)
NOW = watch.datetime(2026, 12, 22, 0, 10, tzinfo=watch.timezone.utc)
WEB = dict(health="healthy", restarts=0, started="now", privileged=False, network="mas_mas",
           user="node", drop=["ALL"], add=None, security=["no-new-privileges:true"],
           ports={"3000/tcp": [{"HostIp": "127.0.0.1", "HostPort": "3101"}]})


class WatchTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.path = self.root / "access"
        self.path.write_bytes(b"")

    def test_private_beta_requires_redirect_api_denial_and_real_landing_page(self):
        def response(status, body=b"", location="/ar/beta", cache="private, no-store"):
            headers = {"Location": location, "Cache-Control": cache}
            return SimpleNamespace(status=status, getheader=headers.get, read=lambda size: body[:size])

        with patch.object(watch.http.client, "HTTPSConnection") as connect:
            get = connect.return_value.getresponse
            redirect, denied, landing = response(302), response(403), response(200, b"<main data-private-beta>")
            get.side_effect = [redirect, denied, landing]
            self.assertTrue(watch.private_beta_ok())
            for sequence in [[response(200)], [response(302, location="/")], [redirect, response(200)],
                             [redirect, denied, response(200)], [response(302, cache="public")], [TimeoutError()]]:
                get.side_effect = sequence
                self.assertFalse(watch.private_beta_ok())

    def test_recent_errors_ignore_query_and_old_entries(self):
        self.path.write_bytes(
            b'- [22/Dec/2026:00:05:00 +0000] "GET /products HTTP/1.1" 500 1\n'
            b'- [22/Dec/2026:00:06:00 +0000] "GET /ar/products?page=secret HTTP/2.0" 503 1\n'
            b'- [22/Dec/2026:02:09:01 +0200] "GET /p/gpu HTTP/2.0" 403 1\n'
            b'- [22/Dec/2026:00:09:00 +0000] "GET /cart HTTP/2.0" 502 1\n'
            b'- [22/Dec/2026:00:09:00 +0000] "POST /login HTTP/2.0" 429 1\n')
        counts, clipped = watch.recent_http(self.path, NOW)
        self.assertFalse(clipped)
        self.assertEqual(counts, dict(http5xx=2, products5xx=1, products403=1, http429=1))
        with patch.object(watch, "TAIL", 110):
            self.assertTrue(watch.recent_http(self.path, NOW)[1])

    def test_docker_logs_do_not_disclose_contents(self):
        with patch.object(watch.subprocess, "run", return_value=SimpleNamespace(
                stdout=b"[ERR] secret 53300:\nFATAL 40P01:\nTypeError: secret\n")):
            self.assertEqual(watch.container_errors("web"), dict(
                error_lines=3, pool_exhausted=True, deadlock=True, tail_limit=False))

    def test_store_isolation_baseline(self):
        self.assertTrue(watch.isolation_ok("mas-web-1", WEB))
        api = dict(WEB, user="app", ports={"8080/tcp": [{"HostIp": "127.0.0.1", "HostPort": "8181"}]})
        self.assertTrue(watch.isolation_ok("mas-api-1", api))
        self.assertTrue(watch.isolation_ok("mas-postgres-1", dict(WEB, ports={"5432/tcp": None},
                                                                  user="", drop=None)))
        self.assertFalse(watch.isolation_ok("mas-postgres-1", WEB))

    def test_drift_is_not_silently_accepted(self):
        for change in [dict(privileged=True), dict(network="host"), dict(add=["X"]), dict(security=[]),
                       dict(drop=None), dict(user="root"), dict(ports=None), dict(ports={}),
                       dict(ports={"3000/tcp": [{"HostIp": "::", "HostPort": "3101"}]}),
                       dict(ports={**WEB["ports"], "extra": [{"HostIp": "127.0.0.1", "HostPort": "2"}]})]:
            self.assertFalse(watch.isolation_ok("mas-web-1", dict(WEB, **change)))

    def test_certificate_requires_both_hostnames_and_never_reads_private_key(self):
        with patch.object(watch.subprocess, "run") as run:
            self.assertTrue(watch.certificate_ok("/public/fullchain.pem", NOW))
            commands = [call.args[0] for call in run.call_args_list]
            self.assertEqual([cmd[cmd.index("-verify_hostname")+1] for cmd in commands],
                             ["mohamedalistore.com", "www.mohamedalistore.com"] * 2)
            self.assertEqual([int(cmd[cmd.index("-attime")+1]) - int(NOW.timestamp()) for cmd in commands],
                             [0, 0, 14 * 86400, 14 * 86400])
            for command in commands:
                self.assertEqual(command[-1], "/public/fullchain.pem")
                self.assertIn("-attime", command)
                self.assertNotIn("privkey", " ".join(command))
        with patch.object(watch.subprocess, "run", side_effect=[None, watch.subprocess.CalledProcessError(2, "verify")]):
            self.assertFalse(watch.certificate_ok("/public/fullchain.pem", NOW))

    @patch.dict(watch.os.environ, {"MAS_WATCH_R2": "0", "MAS_WATCH_PUBLIC_CHAIN": ""})
    def test_unhealthy_and_unreadable_failures(self):
        changed = json.dumps(dict(WEB, health="unhealthy", user="synthetic-user")).encode()
        with patch.object(watch, "ACCESS", self.root / "missing"), \
                patch.object(watch, "docker", side_effect=[changed, OSError(), OSError()]), \
                patch.object(watch, "container_errors", return_value=dict(error_lines=1, pool_exhausted=True, deadlock=False)), \
                patch.object(watch, "probe", return_value=False), \
                patch.object(watch.shutil, "disk_usage", return_value=SimpleNamespace(total=100, free=12)):
            data = watch.collect(NOW, {"mas-web-1": {"started": "before"}})
        self.assertCountEqual(data["alerts"], ["mas-web-1:" + issue for issue in
                              ("health", "restart", "error_lines", "pool_exhausted", "isolation")] +
                              ["mas-api-1:unreadable", "mas-postgres-1:unreadable", "nginx:unreadable",
                               "web:probe", "api:probe", "catalog:probe", "disk:low"])
        self.assertNotIn("synthetic-user", json.dumps(data))

    def test_catalog_probe_rejects_a_success_page_without_product_data(self):
        with patch.object(watch.http.client, "HTTPConnection") as connection:
            response = connection.return_value.getresponse.return_value
            response.status = 200
            response.read.return_value = b'<article class="mas-product-card">'
            markers = (b"mas-product-card", b'data-comparison-version="1"')
            self.assertFalse(watch.probe(3101, "/products", *markers))
            response.read.return_value = b'<article class="mas-product-card" data-comparison-version="1">'
            self.assertTrue(watch.probe(3101, "/products", *markers))
            response.status = 503
            self.assertFalse(watch.probe(3101, "/products", *markers))
            self.assertEqual(connection.return_value.close.call_count, 3)

    def test_backup_status_requires_current_success_and_recent_archive(self):
        now = int(NOW.timestamp())
        for age, lag, ok, expected in [(60, 900, True, True), (27*3600, 1, True, False),
                                       (60, 75*60, True, False), (60, 1, False, False)]:
            self.path.write_text(json.dumps(dict(created=now-age, checked=now-lag, ok=ok)))
            self.assertEqual(watch.backup_state(self.path, now), expected)

    def test_journal_only_on_change_and_keep_last_alert(self):
        output = io.StringIO()
        bad = {"alerts": ["api:probe"]}
        with patch.object(watch, "STATE", self.root), patch.object(watch.os, "umask"), \
                patch.object(watch.sys, "argv", ["watch"]), contextlib.redirect_stdout(output), \
                patch.object(watch, "collect", side_effect=[bad, bad, {"alerts": []}]):
            for _ in range(3):
                watch.main()
        self.assertEqual(len(output.getvalue().splitlines()), 2)
        self.assertEqual(json.loads((self.root / "last-alert.json").read_text()), bad)
        self.assertEqual(json.loads((self.root / "status.json").read_text()), {"alerts": []})


if __name__ == "__main__":
    unittest.main()
