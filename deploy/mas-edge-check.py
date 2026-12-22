#!/usr/bin/python3 -I
"""Compare the MAS HTTPS peer list with Cloudflare. This service never edits nginx."""
from datetime import datetime, timezone
import http.client
import ipaddress
import json
from pathlib import Path
import re


SOURCE = Path("/etc/nginx/snippets/mas-store-edge.conf")
STATE = Path("/var/lib/mas-edge-check")
BOUND = 65536


def checked_networks(values, version):
    if not isinstance(values, list) or not values or len(values) > 512:
        raise ValueError("missing or oversized address family")
    networks = set()
    for raw in values:
        if not isinstance(raw, str) or "/" not in raw:
            raise ValueError("invalid range")
        network = ipaddress.ip_network(raw)
        if network.version != version or not network.is_global or not network.prefixlen or network in networks:
            raise ValueError("unexpected range")
        networks.add(network)
    return networks


def compare(config, payload):
    if payload["success"] is not True:
        raise ValueError("unavailable")
    result = payload["result"]
    expected = checked_networks(result["ipv4_cidrs"], 4) | checked_networks(result["ipv6_cidrs"], 6)
    lines = [s.strip() for s in config.splitlines() if s.strip() and not s.strip().startswith("#")]
    if lines[:2] != ["geo $realip_remote_addr $mas_cloudflare_peer {", "default 0;"] or lines[-1] != "}":
        raise ValueError("unexpected configuration")
    current = set()
    for line in lines[2:-1]:
        match = re.fullmatch(r"([0-9A-Fa-f.:]+/\d+)\s+1;", line)
        if not match:
            raise ValueError("unexpected entry")
        network = ipaddress.ip_network(match[1])
        if network in current:
            raise ValueError("duplicate network")
        current.add(network)
    return dict(ok=current == expected, added=len(expected - current), removed=len(current - expected))


def check():
    conn = http.client.HTTPSConnection("api.cloudflare.com", timeout=8)
    try:
        conn.request("GET", "/client/v4/ips", headers={"Accept": "application/json"})
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError("unexpected response")
        body = response.read(BOUND + 1)
        if len(body) > BOUND:
            raise ValueError("oversized response")
        return compare(SOURCE.read_text(encoding="ascii"), json.loads(body))
    finally:
        conn.close()


def main():
    try:
        data = check()
    except (KeyError, TypeError, ValueError, RecursionError, OSError, http.client.HTTPException):
        # Keep the last successful comparison on transport failure. mas-watch checks freshness.
        raise SystemExit("MAS peer comparison unavailable") from None
    data["checked"] = int(datetime.now(timezone.utc).timestamp())
    tmp = STATE / "result.tmp"
    tmp.write_text(json.dumps(data), encoding="ascii")
    tmp.replace(STATE / "result.json")
    if not data["ok"]:
        raise SystemExit("MAS peer list differs from Cloudflare. Review both IP families.")
    print("MAS peer list matches Cloudflare.")


if __name__ == "__main__":
    main()
