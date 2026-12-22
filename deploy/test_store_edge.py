import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

DIR = Path(__file__).parent / "nginx"
spec = importlib.util.spec_from_file_location("edge", DIR / "render-store-edge.py")
edge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(edge)
check_spec = importlib.util.spec_from_file_location("peer_check", DIR.parent / "mas-edge-check.py")
peer = importlib.util.module_from_spec(check_spec)
check_spec.loader.exec_module(peer)


class StoreEdgeTests(unittest.TestCase):
    def test_comparison_distinguishes_changes_and_bad_data(self):
        config = edge.render(["set_real_ip_from 1.1.1.0/24;", "set_real_ip_from 2606:4700::/32;"])
        result = dict(ipv4_cidrs=["1.1.1.0/24"], ipv6_cidrs=["2606:4700::/32"])
        self.assertEqual(peer.compare(config, dict(success=True, result=result)), dict(ok=True, added=0, removed=0))
        result["ipv4_cidrs"] = ["8.8.8.0/24"]
        self.assertEqual(peer.compare(config, dict(success=True, result=result)), dict(ok=False, added=1, removed=1))
        for values in ([], ["0.0.0.0/0"], ["1.1.1.0/24"]*2, ["2606:4700::/32"]):
            with self.assertRaises(ValueError):
                peer.compare(config, dict(success=True, result=dict(result, ipv4_cidrs=values)))
        with self.assertRaises(ValueError):
            peer.compare(config.replace("default 0;", "default 1;"), dict(success=True, result=result))

    def test_only_bounded_successful_responses_can_update_status(self):
        with patch.object(peer.http.client, "HTTPSConnection") as connect, patch.object(peer, "SOURCE") as source:
            source.read_text.return_value = ""
            response = connect.return_value.getresponse.return_value
            for code, body in [(302, b""), (200, b"x" * (peer.BOUND + 1)), (200, b"{}")]:
                response.status = code
                response.read.return_value = body
                with self.assertRaises((KeyError, ValueError)):
                    peer.check()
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
