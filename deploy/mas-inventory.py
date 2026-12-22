#!/usr/bin/python3 -I
"""Read only the installed OS package manifests of the three running MAS services."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile


SERVICES = {"api": "dpkg", "web": "apk", "postgres": "apk"}
STATE = Path("/var/lib/mas-inventory")


def docker(*args):
    return subprocess.run(["/usr/bin/docker", *args], capture_output=True, check=True, text=True,
                          timeout=15).stdout.strip()


def packages(kind, raw):
    result = []
    if kind == "apk":
        for block in raw.split("\n\n"):
            fields = {line[0]: line[2:] for line in block.splitlines() if line.startswith(("P:", "V:", "A:"))}
            if fields:
                result.append((fields["P"], fields["V"], fields["A"]))
    elif kind == "dpkg":
        for row in raw.splitlines():
            package, version, arch, state = row.split("|")
            if state == "installed":
                result.append((package, version, arch))
    else:
        raise ValueError("Unexpected package format")
    if not result or not all(re.fullmatch(r"[a-zA-Z0-9.+:~_@-]{1,200}", field) for row in result for field in row):
        raise ValueError("Missing or malformed OS package inventory")
    return [dict(name=name, version=version, arch=arch) for name, version, arch in sorted(result)]


def inspect(service, kind):
    container = f"mas-{service}-1"
    fmt = '{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.service"}}|{{.Id}}|{{.Image}}'
    identity = docker("inspect", "--format", fmt, container)
    project, label, cid, image = identity.split("|")
    if (project != "mas" or label != service or not re.fullmatch("[0-9a-f]{64}", cid)
            or not re.fullmatch("sha256:[0-9a-f]{64}", image)):
        raise ValueError("Store service identity mismatch")
    args = (["dpkg-query", "-W", "-f=${Package}|${Version}|${Architecture}|${db:Status-Status}\\n"]
            if kind == "dpkg" else ["cat", "/lib/apk/db/installed"])
    data = packages(kind, docker("exec", cid, *args))
    if docker("inspect", "--format", fmt, container) != identity:
        raise ValueError("Store service was replaced during collection")
    return {"image_id": image, "manager": kind, "packages": data}


def main():
    os.umask(0o077)
    services = {name: inspect(name, kind) for name, kind in SERVICES.items()}
    STATE.mkdir(mode=0o700, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=STATE, delete=False) as file:
        json.dump({"utc": datetime.now(timezone.utc).isoformat(), "services": services}, file)
    os.replace(file.name, STATE / "packages.json")
    for name, data in services.items():
        print(name, len(data["packages"]), "OS packages")


if __name__ == "__main__":
    main()
