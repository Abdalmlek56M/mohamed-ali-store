#!/usr/bin/python3 -I
"""Interactive, host-only provisioning. No uploads, sync, public access or scheduling."""
import argparse
import getpass
from ipaddress import IPv4Address
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import warnings


CONFIG = Path("/etc/mas-r2")
BUCKETS = {"backup": "mas-backups-private", "media": "mas-media-stage", "media-live": "mas-media-private"}
RCLONE = "/usr/local/lib/mas-r2/rclone" if Path("/usr/local/lib/mas-r2/rclone").is_file() else "/usr/bin/rclone"


def validate(value, pattern):
    if not re.fullmatch(pattern, value):
        raise ValueError("Invalid input. Check the Cloudflare R2 values.")
    return value


def run(*args, password=None, capture=False):
    env = {"PATH": "/usr/bin:/bin", "HOME": "/root"}
    network = CONFIG / "network.env"
    if network.exists():
        binding = network.read_text(encoding="ascii").strip()
        if not binding.startswith("RCLONE_BIND="):
            raise ValueError("Expected a private IPv4 binding configuration.")
        env["RCLONE_BIND"] = str(IPv4Address(binding.removeprefix("RCLONE_BIND=")))
    return subprocess.run(
        [RCLONE, *args], check=True, text=True, timeout=45, input=password,
        stdout=subprocess.PIPE if capture else subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        env=env,
    ).stdout


def config_text(kind, account, key, secret, password):
    account = validate(account, r"[0-9a-fA-F]{32}")
    key = validate(key, r"[a-zA-Z0-9]{16,128}")
    secret = validate(secret, r"[a-zA-Z0-9_+/=-]{24,160}")
    text = (
        f"[mas-{kind}]\ntype = s3\nprovider = Cloudflare\n"
        f"access_key_id = {key}\nsecret_access_key = {secret}\n"
        f"endpoint = https://{account}.r2.cloudflarestorage.com\n"
        "region = auto\nno_check_bucket = true\n"
    )
    if kind == "backup":
        validate(password, r"[!-~]{32,128}")
        obscured = run("obscure", "-", password=password + "\n", capture=True).strip()
        text += (
            f"\n[mas-vault]\ntype = crypt\nremote = mas-backup:{BUCKETS[kind]}/archives\n"
            f"filename_encryption = standard\ndirectory_name_encryption = true\npassword = {obscured}\n"
        )
    return text


def provision(kind, directory, config):
    directory.mkdir(mode=0o700, exist_ok=True)
    if directory.is_symlink() or directory.stat().st_uid != os.geteuid() or directory.stat().st_mode & 0o077:
        raise ValueError("Expected a private configuration directory.")
    target = directory / (kind + ".conf")
    if target.exists():
        raise ValueError("Already configured. Existing credentials were not changed.")
    with tempfile.NamedTemporaryFile(mode="w", dir=directory, encoding="ascii") as file:
        file.write(config)
        file.flush()
        os.fsync(file.fileno())
        # Check list permission only. Do not disclose existing object names.
        run("--config", file.name, "lsf", f"mas-{kind}:{BUCKETS[kind]}", "--max-depth", "1",
            "--retries", "1", "--low-level-retries", "1")
        os.link(file.name, target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind", choices=BUCKETS)
    parser.add_argument("--show-input", action="store_true",
                        help="Display all values, including secrets, in this terminal for this run only.")
    args = parser.parse_args()
    kind = args.kind
    if os.geteuid() != 0 or not sys.stdin.isatty():
        raise ValueError("Use a private interactive administrator terminal.")
    os.umask(0o077)
    warnings.simplefilter("error", getpass.GetPassWarning)
    print("Private bucket with automatic location:", BUCKETS[kind])
    if args.show_input:
        print("Visible input: keys and passwords will appear in terminal scrollback. Do not share this screen.")
    prompt = input if args.show_input else getpass.getpass
    account = prompt("Cloudflare Account ID: ")
    key = prompt("R2 Access Key ID: ")
    secret = prompt("R2 Secret Access Key: ")
    password = ""
    if kind == "backup":
        print("Save a unique random 32-128 character password outside the VPS first. Printable ASCII, no spaces.")
        password = prompt("Backup recovery password: ")
        if password != prompt("Repeat recovery password: "):
            raise ValueError("Passwords did not match.")
    provision(kind, CONFIG, config_text(kind, account, key, secret, password))
    print("Configuration saved. List check passed. No files uploaded.")


if __name__ == "__main__":
    try:
        main()
    except ValueError as exc:
        sys.exit(str(exc))
    except (OSError, EOFError, subprocess.SubprocessError, getpass.GetPassWarning, KeyboardInterrupt):
        sys.exit("Setup stopped. Check terminal, account, R2 bucket and permissions.")
