#!/usr/bin/python3 -I
"""Optional external liveness signals. Never forward bodies, status files, hostnames or log lines."""
from datetime import datetime, timezone
import http.client
import json
import os
from pathlib import Path
import re
import sys

HOST = "incidents.betterstack.com"


def healthy(status, now, beta):
    try:
        observed = datetime.fromisoformat(status["utc"])
        if not 0 <= (now - observed).total_seconds() < 300:
            return False, False
        alerts = status["alerts"]
        if not isinstance(alerts, list):
            return False, False
        # A late backup has a separate channel. Other problems must not suppress its success.
        web = (all(a == "backup:offsite" for a in alerts)
               and all(status.get(key) is True for key in ("api", "web", "catalog", "origin_certificate"))
               and (not beta or status.get("private_beta_ok") is True))
        backup = status.get("offsite_backup") is True and "backup:offsite" not in alerts
        return web, backup
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError):
        return False, False


def send(token):
    # Accept only the token, never a URL. HTTPSConnection does not follow redirects.
    if not re.fullmatch(r"[a-zA-Z0-9_-]{12,256}", token):
        return False
    conn = http.client.HTTPSConnection(HOST, timeout=5)
    try:
        conn.request("GET", "/api/v1/heartbeat/" + token)
        return 200 <= conn.getresponse().status < 300
    except (OSError, http.client.HTTPException):
        return False
    finally:
        conn.close()


def run(directory, now, beta=True):
    try:
        status = json.loads((directory / "status").read_text(encoding="utf8"))
        tokens = [(directory / key).read_text(encoding="ascii").strip() for key in ("store", "backup")]
    except (OSError, ValueError):
        return False
    if tokens[0] == tokens[1]:
        return False
    # No signal means the monitor can raise an incident after its grace period.
    sent = [ok and send(key) for ok, key in zip(healthy(status, now, beta), tokens)]
    return all(sent)


if __name__ == "__main__":
    directory = os.environ.get("CREDENTIALS_DIRECTORY")
    if not directory or not run(Path(directory), datetime.now(timezone.utc), os.environ.get("MAS_BETA") != "0"):
        sys.exit("One or more MAS heartbeats withheld or unavailable. Review the local store monitor.")
