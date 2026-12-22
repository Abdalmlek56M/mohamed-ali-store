#!/usr/bin/python3 -I
"""First-time setup only. No network calls, service starts, command-line secrets or overwrites."""
import getpass
import os
from pathlib import Path
import re
import sys
import tempfile
import warnings


DESTINATION = Path("/etc/mas-heartbeat")
CHANNELS = ("store", "backup", "security")
URL = re.compile(r"https://incidents\.betterstack\.com/api/v1/heartbeat/([A-Za-z0-9_-]{12,256})")


def read_tokens(prompt):
    tokens = {}
    for name in CHANNELS:
        supplied = prompt(f"Paste mas-{name} heartbeat URL (hidden), then press Enter: ").strip()
        match = URL.fullmatch(supplied)
        if match is None:
            raise ValueError(f"Invalid mas-{name} URL. Use the original HTTPS heartbeat URL.")
        if match[1] in tokens.values():
            raise ValueError("Use three different heartbeat URLs.")
        tokens[name] = match[1]
        print(f"mas-{name} format accepted.")
    return tokens


def stage(directory, prompt):
    if os.path.lexists(directory):
        raise FileExistsError("Configuration already exists.")
    tokens = read_tokens(prompt)
    with tempfile.TemporaryDirectory(prefix=".mas-setup-", dir=directory.parent) as scratch:
        ready = Path(scratch) / "pending"
        ready.mkdir(mode=0o700)
        for name, token in tokens.items():
            fd = os.open(ready / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w", encoding="ascii") as handle:
                handle.write(token)
                handle.flush()
                os.fsync(handle.fileno())
        if os.path.lexists(directory):
            raise FileExistsError("Configuration already exists.")
        ready.rename(directory)


def main():
    if len(sys.argv) != 1 or os.geteuid() != 0 or not sys.stdin.isatty():
        sys.exit("Use an interactive administrator terminal. Do not pass URLs as arguments.")
    os.umask(0o077)
    warnings.simplefilter("error", getpass.GetPassWarning)
    try:
        stage(DESTINATION, getpass.getpass)
    except FileExistsError:
        sys.exit("Existing setup left unchanged. Review the rotation procedure.")
    except ValueError:
        sys.exit("Invalid or repeated URL. Enter three different original Better Stack heartbeat URLs.")
    except (OSError, getpass.GetPassWarning, KeyboardInterrupt, EOFError):
        sys.exit("Setup interrupted. Check the destination before retrying.")
    print("Three credentials saved. No requests sent. Monitoring activation is a separate step.")


if __name__ == "__main__":
    main()
