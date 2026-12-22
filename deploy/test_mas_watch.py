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

    def test_security_query_only_accepts_counts_and_is_read_only(self):
        with patch.object(watch.subprocess, "run", return_value=SimpleNamespace(stdout="7|5|1|5|1|0|0|0|1\n")) as run:
            counts = watch.security_counts()
            self.assertEqual(counts["sign_ins"], 7)
            self.assertIn("BEGIN READ ONLY;", run.call_args.kwargs["input"])
            self.assertIn("statement_timeout", run.call_args.kwargs["input"])
            self.assertCountEqual(watch.review_flags(counts), ["roles_changed", "backup_deletions",
                                  "repeated_confirmation_failures", "repeated_sign_in_failures"])
            for bad in ("1|0", "7|5|1|5|1|0|0|0|email", "7|5|1|5|1|0|0|0|-1"):
                run.return_value.stdout = bad
                with self.assertRaises(ValueError):
                    watch.security_counts()

    def test_review_is_separate_from_outage_and_no_private_data_in_summary(self):
        counts = dict.fromkeys(watch.SECURITY_FIELDS, 0)
        counts["sign_ins"] = 120
        self.assertEqual(watch.review_flags(counts), [])
        counts["resets"] = 1
        self.assertEqual(watch.review_flags(counts), ["resets"])
        data = dict(utc=NOW.isoformat(), alerts=[], security=counts, review=["resets"],
                    actor="synthetic-secret", nginx=dict(requests=45, url="synthetic-secret"))
        summary = watch.operations_summary(data)
        self.assertEqual(summary["operational_alerts"], 0)
        self.assertTrue(summary["needs_review"])
        self.assertIsNone(summary["checks"]["private_beta_ok"])
        self.assertNotIn("synthetic-secret", json.dumps(summary))
        del data["security"]
        self.assertIsNone(watch.operations_summary(data)["needs_review"])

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
        self.assertEqual({k: counts[k] for k in ("http5xx", "products5xx", "products403", "http429")},
                         dict(http5xx=2, products5xx=1, products403=1, http429=1))
        self.assertEqual(counts["requests"], 4)
        self.assertNotIn("secret", json.dumps(counts))
        with patch.object(watch, "TAIL", 110):
            self.assertTrue(watch.recent_http(self.path, NOW)[1])

    def test_edge_decisions_are_distinct_from_application_limits_and_exclude_identifiers(self):
        base = dict(v=1, at=NOW.timestamp(), id="private-marker", route="orders", status=429,
                    duration=0.3, rate="PASSED", connections="PASSED")
        records = [base, dict(base, rate="REJECTED"), dict(base, connections="REJECTED"),
                   dict(base, route="identity", status=401), dict(base, route="login", status=401),
                   dict(base, at=NOW.timestamp()-301), dict(base, route="untrusted-secret")]
        self.path.write_text("\n".join(map(json.dumps, records)))
        stats, clipped = watch.recent_http(self.path, NOW)
        self.assertFalse(clipped)
        self.assertEqual((stats["edge_rate"], stats["edge_concurrency"], stats["http429"]), (1, 1, 3))
        self.assertEqual(stats["by_route"]["orders"]["limited"], 3)
        self.assertEqual(stats["login_failures"], 1)
        self.assertEqual(stats["invalid_records"], 1)
        self.assertEqual(watch.pressure_alerts(stats), [])
        self.assertEqual(watch.pressure_alerts(dict(invalid_records=5)), ["nginx:log-format"])
        self.assertNotIn("private-marker", json.dumps(stats))
        self.assertNotIn("untrusted-secret", json.dumps(stats))

    def test_alerts_need_a_pattern_and_clear_after_the_window(self):
        base = dict(v=1, at=NOW.timestamp(), route="login", status=400,
                    duration=0.3, rate="PASSED", connections="-")
        records = [base] * 20 + [dict(base, status=429)] * 30 + [dict(base, route="beta", status=200, duration=3)] * 10
        self.path.write_text("\n".join(map(json.dumps, records)))
        stats, _ = watch.recent_http(self.path, NOW)
        self.assertCountEqual(watch.pressure_alerts(stats), ["nginx:throttling", "nginx:login-failures", "nginx:slow"])
        self.assertEqual(watch.pressure_alerts(watch.recent_http(self.path, NOW.replace(minute=16))[0]), [])
        self.assertEqual(watch.pressure_alerts(dict(http429=31, requests=2000, login_failures=2)), [])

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

    @patch.object(watch.socket, "create_connection")
    @patch.object(watch.ssl, "create_default_context")
    def test_local_tls_checks_both_sni_names_and_only_compares_leaf(self, context, connect):
        self.path.write_text("-----BEGIN CERTIFICATE-----\nYWJj\n-----END CERTIFICATE-----\n"
                             "-----BEGIN CERTIFICATE-----\nZGVm\n-----END CERTIFICATE-----\n")
        wrap = context.return_value.wrap_socket
        peer = wrap.return_value.__enter__.return_value.getpeercert
        peer.side_effect = [b"abc", b"abc", b"abc", b"old"]
        self.assertTrue(watch.serving_current_certificate(self.path))
        self.assertEqual([call.kwargs["server_hostname"] for call in wrap.call_args_list],
                         ["mohamedalistore.com", "www.mohamedalistore.com"])
        self.assertTrue(all(call.args[0] == ("127.0.0.1", 443) for call in connect.call_args_list))
        self.assertFalse(watch.serving_current_certificate(self.path))
        connect.side_effect = TimeoutError()
        self.assertFalse(watch.serving_current_certificate(self.path))
        self.path.write_text("incomplete")
        self.assertFalse(watch.serving_current_certificate(self.path))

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

    def test_edge_list_change_and_stale_checks_are_not_healthy(self):
        self.assertEqual(watch.edge_issue(self.path, 0), "edge:unreadable")
        self.path.write_text(json.dumps(dict(ok=True, added=0, removed=0, checked=1)))
        self.assertIsNone(watch.edge_issue(self.path, 2))
        self.assertEqual(watch.edge_issue(self.path, 1 + 30*3600), "edge:stale")
        self.path.write_text(json.dumps(dict(ok=False, added=1, removed=0, checked=1)))
        self.assertEqual(watch.edge_issue(self.path, 2), "edge:review")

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
