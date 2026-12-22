import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location("inventory", Path(__file__).with_name("mas-inventory.py"))
inv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inv)


class InventoryTests(unittest.TestCase):
    def test_only_fields_for_installed_packages(self):
        self.assertEqual(inv.packages("dpkg", "x|1:2.3~4|amd64|installed\ny|1|amd64|config-files"),
                         [dict(name="x", version="1:2.3~4", arch="amd64")])
        self.assertEqual(inv.packages("apk", "P:abc\nV:3-r4\nA:x86_64\nT:hidden\nF:etc"),
                         [dict(name="abc", version="3-r4", arch="x86_64")])
        with self.assertRaises(ValueError):
            inv.packages("apk", "")

    def test_no_exec_for_another_project(self):
        with patch.object(inv, "docker", return_value="other|api|container|image") as run:
            with self.assertRaises(ValueError):
                inv.inspect("api", "dpkg")
            self.assertEqual(run.call_count, 1)

    def test_replacement_rejects_snapshot(self):
        identity = "mas|web|" + "a"*64 + "|sha256:" + "b"*64
        with patch.object(inv, "docker", side_effect=[identity, "P:abc\nV:1\nA:any", "changed"]):
            with self.assertRaisesRegex(ValueError, "replaced"):
                inv.inspect("web", "apk")
