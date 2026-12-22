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


def fresh(status, now):
    try:
        observed = datetime.fromisoformat(status["utc"])
        return 0 <= (now - observed).total_seconds() < 300
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError):
        return False


def healthy(status, now, beta, security=False):
    try:
        if not fresh(status, now):
            return False, False
        alerts = status["alerts"]
        if not isinstance(alerts, list):
            return False, False
        # A late backup has a separate channel. Other problems must not suppress its success.
        web = (all(a == "backup:offsite" or (security and a == "nginx:login-failures") for a in alerts)
               and all(status.get(key) is True for key in ("api", "web", "catalog", "origin_certificate"))
               and (not beta or status.get("private_beta_ok") is True))
        backup = status.get("offsite_backup") is True and "backup:offsite" not in alerts
        return web, backup
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError):
        return False, False


def send(token, failure=False):
    # Accept only the token, never a URL. HTTPSConnection does not follow redirects.
    if not re.fullmatch(r"[a-zA-Z0-9_-]{12,256}", token):
        return False
    conn = http.client.HTTPSConnection(HOST, timeout=5)
    try:
        conn.request("GET", "/api/v1/heartbeat/" + token + ("/fail" if failure else ""))
        return 200 <= conn.getresponse().status < 300
    except (OSError, http.client.HTTPException):
        return False
    finally:
        conn.close()


def run(directory, now, beta=True, security=False):
    try:
        status = json.loads((directory / "status").read_text(encoding="utf8"))
        tokens = [(directory / key).read_text(encoding="ascii").strip() for key in ("store", "backup")]
    except (OSError, ValueError):
        return False
    if (tokens[0] == tokens[1] or not fresh(status, now)
            or not isinstance(status.get("alerts"), list)):
        return False
    security_ok = True
    if security:
        security_ok = False
        try:
            key = (directory / "security").read_text(encoding="ascii").strip()
            review = status.get("review") if fresh(status, now) else None
            if (key not in tokens and isinstance(review, list) and isinstance(status.get("security"), dict)
                    and status["security"] and isinstance(status.get("alerts"), list)
                    and "security:unreadable" not in status["alerts"]):
                # Flag the review window immediately. Do not transmit event details or identities.
                security_ok = send(key, failure=bool(review) or "nginx:login-failures" in status["alerts"])
        except (OSError, ValueError):
            pass
    # A known fault can clear before the missed-heartbeat deadline. Report it now.
    # Missing/stale telemetry or a stopped host still rely on the external deadline.
    checks = healthy(status, now, beta, security and security_ok)
    sent = [send(key, failure=not ok) for ok, key in zip(checks, tokens)]
    # systemd tracks delivery. A successfully reported incident is not a sender error.
    return all(sent) and security_ok


if __name__ == "__main__":
    directory = os.environ.get("CREDENTIALS_DIRECTORY")
    if not directory or not run(Path(directory), datetime.now(timezone.utc),
                                os.environ.get("MAS_BETA") != "0", os.environ.get("MAS_SECURITY") == "1"):
        sys.exit("One or more MAS heartbeats withheld or unavailable. Review the local store monitor.")
