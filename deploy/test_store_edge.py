import importlib.util
from pathlib import Path
import unittest

DIR = Path(__file__).parent / "nginx"
spec = importlib.util.spec_from_file_location("edge", DIR / "render-store-edge.py")
edge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(edge)


class StoreEdgeTests(unittest.TestCase):
    def test_reviewed_ranges_use_connection_peer(self):
        lines = (DIR / "mas-cloudflare-real-ip.conf").read_text(encoding="utf8").splitlines()
        config = edge.render(lines)
        self.assertIn("geo $realip_remote_addr $mas_cloudflare_peer", config)
        self.assertIn("default 0;", config)
        self.assertEqual(config.count(" 1;"), sum(line.startswith("set_real_ip_from ") for line in lines))

    def test_invalid_or_incomplete_list_is_rejected(self):
        for entry in ["", "include file;", "set_real_ip_from 0.0.0.0/0;", "set_real_ip_from 127.0.0.1;",
                      "set_real_ip_from 1.1.1.0/24;"]:
            with self.assertRaises(ValueError):
                edge.render(["set_real_ip_from 1.1.1.0/24;", entry])

    def test_store_template_scopes_guard_to_tls(self):
        site = (DIR / "mohamedalistore.com.conf").read_text(encoding="utf8")
        blocks = site.split("\nserver {")[1:]
        self.assertEqual(len(blocks), 3)
        for block in blocks:
            if "listen 443" in block:
                self.assertIn("if ($mas_cloudflare_peer = 0) { return 403; }", block)
            else:
                self.assertIn("/.well-known/acme-challenge/", block)
                self.assertNotIn("$mas_cloudflare_peer", block)


if __name__ == "__main__":
    unittest.main()
