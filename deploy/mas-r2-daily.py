#!/usr/bin/python3 -I
"""Verify the newest completed scheduled archive on the owner's private crypt remote."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import subprocess
import sys

STATE = Path("/var/lib/mas-r2-daily")
QUERY = """
BEGIN READ ONLY;
SELECT file_name, lower(archive_sha256), extract(epoch from started_at_utc)::bigint
FROM backup_runs WHERE trigger_kind='Scheduled' AND status='Succeeded'
ORDER BY started_at_utc DESC LIMIT 1;
ROLLBACK;
"""


def parse(line, now):
    name, sha, timestamp = line.strip().split("|")
    if not re.fullmatch(r"mas-backup-[0-9]{8}-[0-9]{6}Z(-[0-9a-f]{32})?\.zip", name):
        raise ValueError()
    if not re.fullmatch(r"[a-f0-9]{64}", sha) or not 0 <= now - int(timestamp) < 27 * 3600:
        raise ValueError()
    return name, sha, int(timestamp)


def latest():
    return subprocess.run([
        "/usr/bin/docker", "exec", "-i", "mas-postgres-1", "sh", "-c",
        'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -XAtq -v ON_ERROR_STOP=1'
    ], input=QUERY, capture_output=True, text=True, check=True, timeout=30).stdout


def transfer(name, sha):
    # A separate rclone build avoids altering the distribution package used by other projects.
    subprocess.run(["/bin/bash", "/usr/local/lib/mas-r2/stage-r2-backup.sh", name, sha],
                   env={"PATH": "/usr/local/lib/mas-r2:/usr/bin:/bin", "BACKUP_DIR": "/srv/mas/backups",
                        "RCLONE_CONFIG": "/etc/mas-r2/backup.conf", "MAS_R2_CRYPT_REMOTE": "mas-vault:",
                        "RCLONE_BIND": os.environ["RCLONE_BIND"], "RCLONE_TRANSFERS": "1",
                        "RCLONE_S3_UPLOAD_CONCURRENCY": "2", "RCLONE_BWLIMIT": "8M"},
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def present(name):
    # Recheck reachability and size without downloading the whole archive every 15 minutes.
    source = Path("/srv/mas/backups") / name
    if source.is_symlink() or not source.is_file():
        return False
    stat = subprocess.run([
        "/usr/local/lib/mas-r2/rclone", "--config", "/etc/mas-r2/backup.conf",
        "--bind", os.environ["RCLONE_BIND"], "lsjson", "--stat", "mas-vault:" + name
    ], capture_output=True, timeout=60)
    if stat.returncode in (3, 4):
        return False
    stat.check_returncode()
    metadata = json.loads(stat.stdout)
    return metadata["IsDir"] is False and metadata["Size"] == source.stat().st_size


def check(previous, now):
    name, sha, created = parse(latest(), now)
    if (previous.get("archive"), previous.get("sha256")) != (name, sha) or not present(name):
        transfer(name, sha)
    return {"archive": name, "sha256": sha, "created": created, "checked": now, "ok": True}


def main():
    os.umask(0o077)
    now = int(datetime.now(timezone.utc).timestamp())
    path = STATE / "status.json"
    try:
        previous = json.loads(path.read_text())
        if not isinstance(previous, dict):
            previous = {}
    except (FileNotFoundError, ValueError):
        previous = {}
    try:
        result = check(previous, now)
    except (OSError, KeyError, ValueError, subprocess.SubprocessError):
        result = {"checked": now, "ok": False}
    temp = STATE / "status.tmp"
    temp.write_text(json.dumps(result) + "\n")
    temp.replace(path)
    if not result["ok"]:
        sys.exit("R2 archive check failed or scheduled backup overdue. Check backup runs and remote connectivity.")
    if previous.get("sha256") != result["sha256"]:
        print("Scheduled archive verified after encrypted upload and download.")


if __name__ == "__main__":
    main()
