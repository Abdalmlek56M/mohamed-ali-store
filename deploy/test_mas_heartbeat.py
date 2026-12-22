"""Local synthetic checks. No requests leave the process."""
from datetime import datetime, timezone
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import call, patch


spec = importlib.util.spec_from_file_location("beat", Path(__file__).with_name("mas-heartbeat.py"))
beat = importlib.util.module_from_spec(spec)
spec.loader.exec_module(beat)
NOW = datetime(2026, 12, 22, 12, 0, tzinfo=timezone.utc)
OK = dict(utc=NOW.isoformat(), alerts=[], api=True, web=True, catalog=True, origin_certificate=True,
          private_beta_ok=True, offsite_backup=True)


class HeartbeatTests(unittest.TestCase):
    @patch.object(beat.http.client, "HTTPSConnection")
    def test_private_review_and_recovery_have_no_incident_payload(self, connect):
        conn = connect.return_value
        conn.getresponse.return_value.status = 200
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("store", "backup", "security"):
                (root / name).write_text("example-only-" + name)
            for review, suffix in [(["sensitive-change"], "/fail"), ([], "")]:
                conn.request.reset_mock()
                (root / "status").write_text(json.dumps(dict(OK, security={"resets": len(review)}, review=review)))
                self.assertTrue(beat.run(root, NOW, security=True))
                self.assertEqual(conn.request.call_count, 3)
                self.assertEqual(conn.request.call_args_list[0].args,
                                 ("GET", "/api/v1/heartbeat/example-only-security" + suffix))
                self.assertNotIn("sensitive-change", str(conn.request.call_args_list))

    @patch.object(beat, "send", return_value=True)
    def test_missing_review_duplicate_token_and_stale_data_never_signal_security_success(self, send):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("store", "backup", "security"):
                (root / name).write_text("example-only-" + name)
            (root / "status").write_text(json.dumps(OK))
            self.assertFalse(beat.run(root, NOW, security=True))
            self.assertEqual(send.call_count, 2)
            (root / "security").write_text("example-only-store")
            (root / "status").write_text(json.dumps(dict(OK, security={"resets": 1}, review=["resets"])))
            self.assertFalse(beat.run(root, NOW, security=True))
            self.assertEqual(send.call_count, 4)
            self.assertFalse(beat.run(root, NOW.replace(hour=13), security=True))
            self.assertEqual(send.call_count, 4)

    def test_only_fresh_snapshots(self):
        self.assertEqual(beat.healthy(OK, NOW, True), (True, True))
        for stamp in ["2026-12-22T11:55:00+00:00", "2026-12-22T12:00:01+00:00", None, "bad"]:
            self.assertEqual(beat.healthy(dict(OK, utc=stamp), NOW, True), (False, False))

    def test_backup_and_store_have_separate_alerts(self):
        login = dict(OK, alerts=["nginx:login-failures"])
        self.assertEqual(beat.healthy(login, NOW, True, security=True), (True, True))
        self.assertEqual(beat.healthy(login, NOW, True), (False, True))
        for flag in ["private_beta_ok", "origin_certificate", "web", "catalog", "api"]:
            self.assertEqual(beat.healthy({**OK, flag: False}, NOW, True), (False, True))
        self.assertEqual(beat.healthy(dict(OK, alerts=["backup:offsite"]), NOW, True), (True, False))
        self.assertEqual(beat.healthy(dict(OK, alerts=["nginx:5xx"]), NOW, True), (False, True))

    @patch.object(beat.http.client, "HTTPSConnection")
    def test_reject_urls_and_redirects(self, connect):
        self.assertFalse(beat.send("https://invalid.example"))
        connect.assert_not_called()
        connect.return_value.getresponse.return_value.status = 302
        self.assertFalse(beat.send("synthetic-example-token"))
        connect.assert_called_once_with("incidents.betterstack.com", timeout=5)
        connect.return_value.request.assert_called_once_with("GET", "/api/v1/heartbeat/synthetic-example-token")

    @patch.object(beat, "send", return_value=True)
    def test_missing_duplicate_and_recovery(self, send):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.assertFalse(beat.run(root, NOW))
            (root / "status").write_text(json.dumps(OK))
            for key in ("store", "backup"):
                (root / key).write_text("synthetic-first")
            self.assertFalse(beat.run(root, NOW))
            send.assert_not_called()
            (root / "backup").write_text("synthetic-second")
            (root / "status").write_text(json.dumps(dict(OK, private_beta_ok=False)))
            self.assertTrue(beat.run(root, NOW))
            self.assertEqual(send.call_args_list, [call("synthetic-first", failure=True),
                                                  call("synthetic-second", failure=False)])
            (root / "status").write_text(json.dumps(OK))
            self.assertTrue(beat.run(root, NOW))
            self.assertEqual(send.call_count, 4)

    @patch.object(beat.http.client, "HTTPSConnection")
    def test_short_outage_and_recovery_are_reported_on_the_affected_channel_only(self, connect):
        conn = connect.return_value
        conn.getresponse.return_value.status = 204
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("store", "backup", "security"):
                (root / name).write_text("example-only-" + name)
            for flags, failed in [
                (["backup:offsite"], {"backup"}),
                (["nginx:5xx"], {"store"}),
                (["nginx:login-failures"], {"security"}),
                (["nginx:5xx", "backup:offsite"], {"store", "backup"}),
                ([], set()),
            ]:
                conn.request.reset_mock()
                snapshot = dict(OK, alerts=flags, security={"resets": 0}, review=[])
                (root / "status").write_text(json.dumps(snapshot))
                self.assertTrue(beat.run(root, NOW, security=True))
                expected = [call("GET", "/api/v1/heartbeat/example-only-" + name +
                                 ("/fail" if name in failed else ""))
                            for name in ("security", "store", "backup")]
                self.assertEqual(conn.request.call_args_list, expected)

    @patch.object(beat, "send")
    def test_invalid_snapshot_does_not_report_a_false_incident_or_recovery(self, send):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("store", "backup", "security"):
                (root / name).write_text("example-only-" + name)
            for snapshot in [None, [], {}, dict(OK, alerts=None), dict(OK, utc="bad")]:
                (root / "status").write_text(json.dumps(snapshot))
                self.assertFalse(beat.run(root, NOW, security=True))
            send.assert_not_called()

    @patch.object(beat, "send", side_effect=[False, True])
    def test_failed_delivery_does_not_suppress_the_other_signal(self, send):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("store", "backup"):
                (root / name).write_text("example-only-" + name)
            (root / "status").write_text(json.dumps(dict(OK, web=False)))
            self.assertFalse(beat.run(root, NOW))
            self.assertEqual(send.call_args_list, [call("example-only-store", failure=True),
                                                  call("example-only-backup", failure=False)])
