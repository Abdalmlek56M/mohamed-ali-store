import importlib.util
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("daily", Path(__file__).with_name("mas-r2-daily.py"))
daily = importlib.util.module_from_spec(spec)
spec.loader.exec_module(daily)
NAME = "mas-backup-20261222-015714Z.zip"
SHA = "a" * 64
ROW = f"{NAME}|{SHA}|100000"


class DailyTests(unittest.TestCase):
    def test_rejects_missing_or_stale_archive_and_invalid_manifest(self):
        for row in ["", "../" + ROW, ROW.replace(SHA, ""), ROW + "\n" + ROW]:
            with self.assertRaises(ValueError):
                daily.parse(row, 101000)
        for now in [99999, 100000 + 27 * 3600]:
            with self.assertRaises(ValueError):
                daily.parse(ROW, now)

    def test_skip_verified_copy_until_archive_changes(self):
        with patch.object(daily, "latest", return_value=ROW), patch.object(daily, "transfer") as transfer, \
                patch.object(daily, "present", side_effect=[True, False]):
            record = daily.check({}, 100020)
            self.assertTrue(record["ok"])
            self.assertEqual(daily.check(record, 101000)["checked"], 101000)
            transfer.assert_called_once_with(NAME, SHA)
            daily.check(dict(record, sha256="b"*64), 101100)
            self.assertEqual(transfer.call_count, 2)
            daily.check(record, 101200)
            self.assertEqual(transfer.call_count, 3)

    def test_failed_copy_never_marks_success(self):
        with patch.object(daily, "latest", return_value=ROW), patch.object(
                daily, "transfer", side_effect=subprocess.CalledProcessError(1, "test")):
            with self.assertRaises(subprocess.CalledProcessError):
                daily.check({}, 100001)


if __name__ == "__main__":
    unittest.main()
