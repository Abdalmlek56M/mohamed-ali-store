#!/usr/bin/python3 -I
"""Local health and error snapshots for MAS. Never persist raw logs, URLs, headers or bodies."""
import http.client
import json
import math
import os
from pathlib import Path
import re
import shutil
import socket
import ssl
import subprocess
import sys
from datetime import datetime, timezone


STATE = Path("/var/lib/mas-watch")
R2_STATUS = Path("/var/lib/mas-r2-daily/status.json")
ACCESS = Path("/var/log/nginx/mas.access.log")
TAIL = 4 * 1024 * 1024
WINDOW = 300
CONTAINERS = ("mas-web-1", "mas-api-1", "mas-postgres-1")
# Only inspect the store's selected fields. Never read environment variables or mount contents.
INSPECT = (
    '{"health":{{json .State.Health.Status}},"restarts":{{json .RestartCount}},'
    '"started":{{json .State.StartedAt}},"privileged":{{json .HostConfig.Privileged}},'
    '"security":{{json .HostConfig.SecurityOpt}},"drop":{{json .HostConfig.CapDrop}},'
    '"add":{{json .HostConfig.CapAdd}},"user":{{json .Config.User}},'
    '"network":{{json .HostConfig.NetworkMode}},"ports":{{json .NetworkSettings.Ports}}}'
)
APP_PORTS = {"mas-web-1": ("3000/tcp", "3101"), "mas-api-1": ("8080/tcp", "8181")}
ACCESS_LINE = re.compile(rb'\[([^]]+)\] "([A-Z]+) ([^ ?"]+)[^"]* HTTP/[^"]+" (\d{3}) ')
ERROR = re.compile(rb"\b(?:ERR|FTL|FATAL|PANIC)\b|(?:^|\s)(?:Type|Reference|Range)?Error:|Unhandled exception")


ROUTES = {"page", "static", "media", "login", "identity", "orders", "admin", "api", "product", "beta", "health"}


def parse_access(line):
    """Read both formats during rotation. Never return identifiers, IPs, paths or query text."""
    if line.startswith(b"{"):
        item = json.loads(line)
        if item["v"] != 1 or item["route"] not in ROUTES:
            raise ValueError("unexpected record")
        at = float(item["at"])
        duration = float(item["duration"])
        status = int(item["status"])
        if not math.isfinite(at) or not math.isfinite(duration) or duration < 0 or not 100 <= status <= 599:
            raise ValueError("invalid metrics")
        return at, item["route"], status, duration, item["rate"] == "REJECTED", item["connections"] == "REJECTED"
    match = ACCESS_LINE.search(line)
    if not match:
        return None
    at = datetime.strptime(match[1].decode("ascii"), "%d/%b/%Y:%H:%M:%S %z").timestamp()
    product = re.fullmatch(rb"(?:/ar)?/(?:products/?|p/[^/]+/?)", match[3]) is not None
    return at, "product" if product else "legacy", int(match[4]), None, False, False


def pressure_alerts(metrics):
    alerts = []
    denied = metrics.get("http429", 0)
    if denied >= 150 or (denied >= 30 and denied * 10 >= metrics.get("requests", 0)):
        alerts.append("nginx:throttling")
    if metrics.get("login_failures", 0) >= 20:
        alerts.append("nginx:login-failures")
    if metrics.get("slow_dynamic", 0) >= 10 and metrics["slow_dynamic"] * 5 >= metrics["dynamic_samples"]:
        alerts.append("nginx:slow")
    if metrics.get("invalid_records", 0) >= 5:
        alerts.append("nginx:log-format")
    return alerts


# Only counts leave PostgreSQL. Neither subject ids nor audit payloads are exported.
SECURITY_FIELDS = ("sign_ins", "login_denied", "repeat_accounts", "step_up_denied", "roles_changed",
                   "users_invited", "resets", "backup_downloads", "backup_deletions")
SECURITY_QUERY = """
BEGIN READ ONLY;
SET LOCAL statement_timeout = '1500ms';
SET LOCAL lock_timeout = '300ms';
WITH recent AS MATERIALIZED (
    SELECT event_type, outcome, subject_user_account_id FROM security_audit_events
    WHERE occurred_at_utc >= now() - interval '5 minutes' AND occurred_at_utc <= now()
), repeated AS (
    SELECT 1 FROM recent WHERE event_type='Identity.Login.Failed' AND subject_user_account_id IS NOT NULL
    GROUP BY subject_user_account_id HAVING count(*) >= 5
)
SELECT count(*) FILTER (WHERE event_type='Identity.Login.Succeeded'),
       count(*) FILTER (WHERE event_type='Identity.Login.Failed'),
       (SELECT count(*) FROM repeated),
       count(*) FILTER (WHERE event_type='Identity.StepUp.Failed'),
       count(*) FILTER (WHERE event_type IN ('Identity.RoleCreated','Identity.RolePermissionsChanged',
                                             'Identity.UserRolesChanged') AND outcome='Succeeded'),
       count(*) FILTER (WHERE event_type='Identity.UserInvited' AND outcome='Succeeded'),
       count(*) FILTER (WHERE event_type='System.DataReset' AND outcome='Succeeded'),
       count(*) FILTER (WHERE event_type='System.BackupDownloaded' AND outcome='Succeeded'),
       count(*) FILTER (WHERE event_type='System.BackupDeleted' AND outcome='Succeeded')
FROM recent;
ROLLBACK;
"""


def security_counts():
    row = subprocess.run([
        "/usr/bin/docker", "exec", "-i", "mas-postgres-1", "sh", "-c",
        'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -XAtq -v ON_ERROR_STOP=1'
    ], input=SECURITY_QUERY, capture_output=True, text=True, check=True, timeout=5).stdout.strip().split("|")
    if len(row) != len(SECURITY_FIELDS) or not all(re.fullmatch("[0-9]{1,12}", value) for value in row):
        raise ValueError("Unexpected audit summary")
    return dict(zip(SECURITY_FIELDS, map(int, row)))


def review_flags(counts):
    flags = [name for name in ("roles_changed", "users_invited", "resets", "backup_downloads", "backup_deletions")
             if counts[name]]
    if counts["repeat_accounts"] or counts["login_denied"] >= 20:
        flags.append("repeated_sign_in_failures")
    if counts["step_up_denied"] >= 5:
        flags.append("repeated_confirmation_failures")
    return flags


def recent_http(path, now):
    counts = {"http5xx": 0, "http429": 0, "products5xx": 0, "products403": 0}
    stats = dict(requests=0, edge_rate=0, edge_concurrency=0, login_failures=0, dynamic_samples=0,
                 slow_dynamic=0, invalid_records=0, by_route={})
    end = now.timestamp()
    with path.open("rb") as log:
        log.seek(0, os.SEEK_END)
        clipped = log.tell() > TAIL
        log.seek(max(0, log.tell() - TAIL))
        if clipped:
            log.readline()
        scanned = False
        for line in log:
            try:
                row = parse_access(line)
            except (ValueError, KeyError, TypeError, OverflowError, RecursionError):
                stats["invalid_records"] += 1
                continue
            if not row:
                continue
            at, route, status, duration, rate, concurrency = row
            if not scanned:
                clipped = clipped and end - at < WINDOW
                scanned = True
            if not 0 <= end - at < WINDOW:
                continue
            is_product = route == "product"
            stats["requests"] += 1
            stats["edge_rate"] += int(rate)
            stats["edge_concurrency"] += int(concurrency)
            stats["login_failures"] += int(route == "login" and status in (400, 401, 403))
            if duration is not None and route in ("page", "product", "api", "beta", "orders", "health") and 200 <= status < 300:
                stats["dynamic_samples"] += 1
                stats["slow_dynamic"] += int(duration >= 3)
            group = stats["by_route"].setdefault(route, {"count": 0, "limited": 0, "errors": 0})
            group["count"] += 1
            group["limited"] += int(status == 429)
            group["errors"] += int(status >= 500)
            counts["http5xx"] += int(status >= 500)
            counts["http429"] += int(status == 429)
            counts["products5xx"] += int(status >= 500 and is_product)
            counts["products403"] += int(status == 403 and is_product)
    return {**counts, **stats}, clipped or not scanned


def docker(*args):
    return subprocess.run(["/usr/bin/docker", *args], check=True, capture_output=True, timeout=6).stdout


def container_errors(name):
    # Only count lines. One exception may span several lines.
    logs = subprocess.run(["/usr/bin/docker", "logs", "--since", f"{WINDOW}s", "--tail", "3000", name],
                          check=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=6).stdout
    lines = logs.splitlines()
    return {"error_lines": sum(bool(ERROR.search(line)) for line in lines),
            "pool_exhausted": b"53300:" in logs, "deadlock": b"40P01:" in logs,
            "tail_limit": len(lines) >= 3000}


def probe(port, path, *markers):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=6)
    try:
        conn.request("GET", path)
        response = conn.getresponse()
        if response.status != 200:
            return False
        body = response.read(1024 * 1024 if path == "/products" else 32768)
        return all(marker in body for marker in markers)
    except (OSError, http.client.HTTPException):
        return False
    finally:
        conn.close()


def private_beta_ok():
    """Verify the public gate through the normal hostname, without following redirects or signing in."""
    host = "mohamedalistore.com"
    for path, expected in (("/ar/products", 302), ("/api/v1/store/items?pageSize=1", 403), ("/ar/beta", 200)):
        conn = http.client.HTTPSConnection(host, timeout=5)
        try:
            conn.request("GET", path)
            response = conn.getresponse()
            if response.status != expected or "no-store" not in response.getheader("Cache-Control", "").lower():
                return False
            if expected == 302 and response.getheader("Location") not in ("/ar/beta", "https://" + host + "/ar/beta"):
                return False
            if expected == 200 and b"data-private-beta" not in response.read(65536):
                return False
        except (OSError, http.client.HTTPException):
            return False
        finally:
            conn.close()
    return True


def backup_state(path, now):
    try:
        record = json.loads(path.read_text())
        return (record["ok"] is True and 0 <= now - int(record["checked"]) < 75 * 60
                and 0 <= now - int(record["created"]) < 27 * 3600)
    except (OSError, KeyError, TypeError, ValueError):
        return False


def isolation_ok(name, info):
    if info["privileged"] is not False or info["network"] != "mas_mas" or info["add"]:
        return False
    if "no-new-privileges:true" not in (info["security"] or []):
        return False
    if not isinstance(info["ports"], dict):
        return False
    published = {key: bindings for key, bindings in info["ports"].items() if bindings}
    if name == "mas-postgres-1":
        return not published
    port, host_port = APP_PORTS[name]
    return (published == {port: [{"HostIp": "127.0.0.1", "HostPort": host_port}]}
            and info["user"] == {"mas-web-1": "node", "mas-api-1": "app"}[name]
            and "ALL" in (info["drop"] or []))


STORE_HOSTS = ("mohamedalistore.com", "www.mohamedalistore.com")


def serving_current_certificate(chain):
    """Match the leaf served by both local TLS virtual hosts, independently of Cloudflare."""
    try:
        first, sep, _ = Path(chain).read_text(encoding="ascii").partition("-----END CERTIFICATE-----")
        if not sep:
            return False
        expected = ssl.PEM_cert_to_DER_cert(first + sep)
        context = ssl.create_default_context()
        for host in STORE_HOSTS:
            with socket.create_connection(("127.0.0.1", 443), timeout=3) as raw:
                with context.wrap_socket(raw, server_hostname=host) as tls:
                    if tls.getpeercert(binary_form=True) != expected:
                        return False
        return True
    except (OSError, ValueError):
        return False


def edge_issue(path, now):
    try:
        state = json.loads(path.read_text(encoding="ascii"))
        if not 0 <= now - int(state["checked"]) < 30 * 3600:
            return "edge:stale"
        if state["ok"] is not True or state["added"] != 0 or state["removed"] != 0:
            return "edge:review"
    except (KeyError, OSError, ValueError, TypeError, OverflowError):
        return "edge:unreadable"
    return None


def certificate_ok(chain, now):
    """Check the public origin chain on disk, including both storefront hostnames."""
    for timestamp in (int(now.timestamp()), int(now.timestamp()) + 14 * 86400):
        for host in STORE_HOSTS:
            try:
                subprocess.run(["/usr/bin/openssl", "verify", "-purpose", "sslserver",
                                "-verify_hostname", host, "-attime", str(timestamp), "-untrusted", chain, chain],
                               check=True, timeout=3, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except (OSError, subprocess.SubprocessError):
                return False
    return True


def collect(now, previous):
    alerts = []
    stats = {"utc": now.isoformat(timespec="seconds"), "window_seconds": WINDOW, "alerts": alerts}
    if os.environ.get("MAS_WATCH_EDGE") == "1":
        issue = edge_issue(Path("/var/lib/mas-edge-check/result.json"), int(now.timestamp()))
        stats["edge_ranges"] = issue is None
        if issue:
            alerts.append(issue)
    if os.environ.get("MAS_WATCH_SECURITY") == "1":
        try:
            stats["security"] = security_counts()
            stats["review"] = review_flags(stats["security"])
        except (OSError, ValueError, subprocess.SubprocessError):
            alerts.append("security:unreadable")
    chain = os.environ.get("MAS_WATCH_PUBLIC_CHAIN")
    if chain:
        stats["origin_certificate"] = certificate_ok(chain, now)
        if not stats["origin_certificate"]:
            alerts.append("tls:origin")
        elif not serving_current_certificate(chain):
            stats["origin_certificate"] = False
            alerts.append("tls:served-chain")
    if os.environ.get("MAS_WATCH_R2") == "1":
        stats["offsite_backup"] = backup_state(R2_STATUS, int(now.timestamp()))
        if not stats["offsite_backup"]:
            alerts.append("backup:offsite")
    for name in CONTAINERS:
        try:
            info = json.loads(docker("inspect", "--format", INSPECT, name))
            status, started = info["health"], info["started"]
            isolated = isolation_ok(name, info)
            stats[name] = {"health": status, "restarts": int(info["restarts"]), "started": started,
                           "isolation_ok": isolated, **container_errors(name)}
            if not isolated:
                alerts.append(name + ":isolation")
            prior = previous.get(name, {})
            if prior and prior.get("started") != started:
                alerts.append(name + ":restart")
            if status != "healthy":
                alerts.append(name + ":health")
            for issue in ("error_lines", "pool_exhausted", "deadlock"):
                if stats[name][issue]:
                    alerts.append(name + ":" + issue)
        except (OSError, KeyError, TypeError, ValueError, subprocess.SubprocessError):
            alerts.append(name + ":unreadable")
    for key, port, path, *markers in [
        ("api", 8181, "/health/ready", b"Healthy"),
        ("web", 3101, "/robots.txt", b"Sitemap:"),
        # A 200 error shell can have no cards. Never require a standalone price on conditional offers.
        ("catalog", 3101, "/products", b"<article ", b"mas-product-card", b'data-comparison-version="1"',
         b"data-mas-product-id=", b"data-mas-stock=", b'data-currency="EGP"', b"data-mas-final-price="),
    ]:
        stats[key] = probe(port, path, *markers)
        if not stats[key]:
            alerts.append(key + ":probe")
    if os.environ.get("MAS_WATCH_PRIVATE_BETA") == "1":
        stats["private_beta_ok"] = private_beta_ok()
        if not stats["private_beta_ok"]:
            alerts.append("private-beta:probe")
    try:
        stats["nginx"], stats["partial_window"] = recent_http(ACCESS, now)
        alerts.extend(pressure_alerts(stats["nginx"]))
        for counter, issue in (("http5xx", "5xx"), ("products403", "products403")):
            if stats["nginx"][counter]:
                alerts.append("nginx:" + issue)
    except OSError:
        alerts.append("nginx:unreadable")
    disk = shutil.disk_usage("/srv/mas")
    stats["free_percent"] = round(100 * disk.free / disk.total, 1)
    if stats["free_percent"] < 15:
        alerts.append("disk:low")
    return stats


def save(name, data):
    target = STATE / name
    temp = target.with_suffix(".tmp")
    temp.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    temp.replace(target)


def operations_summary(data):
    """Fixed private contract for a future read-only collector. No direct access to the store."""
    metrics = data.get("nginx", {})
    checks = ("api", "web", "catalog", "origin_certificate", "private_beta_ok", "offsite_backup")
    counters = ("requests", "http5xx", "http429", "edge_rate", "edge_concurrency", "slow_dynamic", "dynamic_samples")
    return {
        "version": 1, "site": "mas", "observed_at": data["utc"], "stale_after_seconds": 300,
        "window_seconds": WINDOW, "partial_window": data.get("partial_window", True),
        "checks": {key: data.get(key) for key in checks},
        "http": {key: metrics.get(key) for key in counters},
        "security": {key: data.get("security", {}).get(key) for key in SECURITY_FIELDS},
        "needs_review": bool(data.get("review")) if "security" in data else None,
        "operational_alerts": len(data["alerts"]),
    }


def main():
    os.umask(0o077)
    if sys.argv[1:] == ["--check"]:
        print(json.dumps(collect(datetime.now(timezone.utc), {})))
        return
    if len(sys.argv) != 1:
        sys.exit("Usage: mas-watch [--check]")
    STATE.mkdir(mode=0o700, exist_ok=True)
    try:
        previous = json.loads((STATE / "status.json").read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        previous = {}
    data = collect(datetime.now(timezone.utc), previous)
    save("status.json", data)
    if os.environ.get("MAS_WATCH_SECURITY") == "1":
        save("operations-v1.json", operations_summary(data))
        flags = data.get("review", [])
        if flags:
            save("last-review.json", {"utc": data["utc"], "review": flags, "counts": data["security"]})
        if flags != previous.get("review", []) and "security" in data:
            print("<4>MAS security review " + ", ".join(flags) if flags else "<6>MAS review window cleared")
    issues = data["alerts"]
    if issues:
        save("last-alert.json", data)
    if issues != previous.get("alerts"):
        print("<3>MAS alert " + ", ".join(issues) if issues else "<6>MAS checks healthy")


if __name__ == "__main__":
    main()
