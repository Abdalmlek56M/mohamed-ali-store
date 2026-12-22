#!/usr/bin/python3 -I
"""Local health and error snapshots for MAS. Never persist raw logs, URLs, headers or bodies."""
import http.client
import json
import os
from pathlib import Path
import re
import shutil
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


def recent_http(path, now):
    counts = {"http5xx": 0, "http429": 0, "products5xx": 0, "products403": 0}
    with path.open("rb") as log:
        log.seek(0, os.SEEK_END)
        clipped = log.tell() > TAIL
        log.seek(max(0, log.tell() - TAIL))
        if clipped:
            log.readline()
        scanned = False
        for line in log:
            match = ACCESS_LINE.search(line)
            if not match:
                continue
            try:
                at = datetime.strptime(match[1].decode("ascii"), "%d/%b/%Y:%H:%M:%S %z")
            except ValueError:
                continue
            if not scanned:
                clipped = clipped and (now - at).total_seconds() < WINDOW
                scanned = True
            if not 0 <= (now - at).total_seconds() < WINDOW:
                continue
            status = int(match[4])
            is_product = re.fullmatch(rb"(?:/ar)?/(?:products/?|p/[^/]+/?)", match[3]) is not None
            counts["http5xx"] += int(status >= 500)
            counts["http429"] += int(status == 429)
            counts["products5xx"] += int(status >= 500 and is_product)
            counts["products403"] += int(status == 403 and is_product)
    return counts, clipped or not scanned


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


def certificate_ok(chain, now):
    """Check the public origin chain on disk, including both storefront hostnames."""
    for timestamp in (int(now.timestamp()), int(now.timestamp()) + 14 * 86400):
        for host in ("mohamedalistore.com", "www.mohamedalistore.com"):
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
    chain = os.environ.get("MAS_WATCH_PUBLIC_CHAIN")
    if chain:
        stats["origin_certificate"] = certificate_ok(chain, now)
        if not stats["origin_certificate"]:
            alerts.append("tls:origin")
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
    issues = data["alerts"]
    if issues:
        save("last-alert.json", data)
    if issues != previous.get("alerts"):
        print("<3>MAS alert " + ", ".join(issues) if issues else "<6>MAS checks healthy")


if __name__ == "__main__":
    main()
