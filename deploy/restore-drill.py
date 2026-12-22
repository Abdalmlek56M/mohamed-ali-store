"""Restore a trusted MAS zip from stdin in disposable PostgreSQL 17. See docs/a14-acceptance.md."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import zipfile


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(stream):
    return hashlib.file_digest(stream, "sha256").hexdigest()


def docker(*args, **kwargs):
    return subprocess.run(["docker", *args], check=True, stdout=subprocess.PIPE,
                          timeout=240, **kwargs).stdout.decode().strip()


def restore_media(archive, directory):
    hashes = {}
    for entry in archive.infolist():
        if entry.filename in ("manifest.json", "database.dump"):
            continue
        name = entry.filename.removeprefix("media/")
        require(name != entry.filename and name and not entry.is_dir() and
                not Path(name).is_absolute() and ".." not in Path(name).parts,
                "Unexpected archive path")
        target = directory / name
        target.parent.mkdir(parents=True, exist_ok=True)
        with archive.open(entry) as src, target.open("xb") as dest:
            shutil.copyfileobj(src, dest)
        with target.open("rb") as file:
            hashes[name] = digest(file)
    return hashes


def read_snapshot(container, db, roles, dump=None):
    def execute(*args, **kwargs):
        return docker("exec", "-i", container, *args, **kwargs)

    def query(sql):
        return execute("psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "mas",
                       "-d", db, "-c", sql)

    if dump:
        execute("createdb", "-U", "mas", db)
        flags = [] if roles else ["--no-owner", "--no-privileges"]
        with dump.open("rb") as src:
            execute("pg_restore", "--exit-on-error", *flags,
                    "-U", "mas", "-d", db, stdin=src)
    if roles:
        grants = query("""
            SELECT tableowner = 'hardware_store_audit_owner'
               AND has_table_privilege('hardware_store_app', 'security_audit_events', 'SELECT')
               AND has_table_privilege('hardware_store_app', 'security_audit_events', 'INSERT')
               AND NOT has_table_privilege('hardware_store_app', 'security_audit_events', 'UPDATE,DELETE,TRUNCATE')
               AND has_table_privilege('hardware_store_app', 'stock_items', 'SELECT')
               AND has_table_privilege('hardware_store_app', 'store_orders', 'INSERT')
            FROM pg_tables WHERE schemaname='public' AND tablename='security_audit_events'
        """)
        require(grants == "t", "Restored application grants or audit ownership differ")
        check_audit_grants(query)
        print(db, "runtime access and both audit logs' grants OK")
    migrations = set(query('SELECT "MigrationId" FROM "__EFMigrationsHistory"').splitlines())
    keys = set(query("""
        SELECT DISTINCT photo->>k FROM stock_items,
          jsonb_array_elements(photos::jsonb) AS photo,
          unnest(ARRAY['storageKey','thumbnailStorageKey','originalStorageKey']) AS k
        WHERE coalesce(photo->>k, '') <> ''
        UNION SELECT unnest(ARRAY[storage_key,thumbnail_storage_key,original_storage_key])
          FROM content_media_assets WHERE deleted_at_utc IS NULL
    """).splitlines()) - {""}
    tables = ("stock_items", "inventory_units", "store_orders", "invoices",
              "money_accounts", "money_movements", "audit_entries", "security_audit_events")
    counts = {table: int(query(f"SELECT count(*) FROM {table}")) for table in tables}
    # Compare balances per account without recording account identifiers or amounts in logs.
    balances = query("""
        SELECT a.id, a.opening_balance, count(m.id), coalesce(sum(m.amount),0)
        FROM money_accounts a LEFT JOIN money_movements m ON m.account_id=a.id
        GROUP BY a.id, a.opening_balance ORDER BY a.id
    """)
    print(db, "migrations", len(migrations), "media references", len(keys), counts)
    return migrations, keys, counts, balances


def check_audit_grants(query):
    # AuditDays is derived from audit entries. Check both persisted append-only journals.
    protected = query("""
        SELECT count(*) = 2 AND bool_and(
            has_table_privilege('hardware_store_app', oid, 'SELECT')
            AND has_table_privilege('hardware_store_app', oid, 'INSERT')
            AND NOT has_table_privilege('hardware_store_app', oid, 'UPDATE,DELETE,TRUNCATE')
            AND NOT has_any_column_privilege('hardware_store_app', oid, 'UPDATE')
            AND NOT pg_has_role('hardware_store_app', relowner, 'MEMBER'))
        FROM pg_class
        WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r','p')
        AND relname IN ('audit_entries', 'security_audit_events')
    """)
    require(protected == "t", "Both audit logs must remain append-only for the application role")


def compare_release(container, folder, scheduled, hashes, roles):
    with tarfile.open(folder / "api_media.tar", "r|") as archive:
        media = {str(Path(f.name)): digest(archive.extractfile(f)) for f in archive if f.isfile()}
    release = read_snapshot(container, "before_release", roles, folder / "pre.dump")
    require(release[1] <= media.keys(), "Missing release media references")
    print("Media added / removed / changed:", len(media.keys() - hashes.keys()),
          len(hashes.keys() - media.keys()), sum(media[k] != hashes[k] for k in media.keys() & hashes.keys()),
          "accounts and movement totals identical:",
          release[3] == scheduled[3], "changed counts:",
          [t for t, n in release[2].items() if scheduled[2][t] != n])
    return release[0]


def migrate_copy(container, password, image, before, expected, roles):
    # Share only the network namespace of the disconnected drill container.
    connection = f"Host=127.0.0.1;Database=scheduled;Username=mas;Password={password}"
    docker("run", "--rm", "--pull=never", "--network=container:" + container,
           "--memory=640m", "--cpus=1", "-e", "ASPNETCORE_ENVIRONMENT=Development",
           "-e", "Preview__Enabled=false", "-e", "ConnectionStrings__Default",
           "-e", "ConnectionStrings__Migrations", image, "--migrate",
           env={**os.environ, "ConnectionStrings__Default": connection,
                "ConnectionStrings__Migrations": connection})
    after = read_snapshot(container, "scheduled", roles)
    require(before[0] <= after[0] and expected <= after[0], "Migration history incomplete")
    require(before[1:] == after[1:], "Review changed counts, media or account totals after migration")
    print("Upgrade verified on isolated copy.")


def drill(args, folder):
    dump = folder / "scheduled.dump"
    with tempfile.TemporaryFile(dir=folder) as source:
        shutil.copyfileobj(sys.stdin.buffer, source)
        source.seek(0)
        if args.archive_sha256:
            require(digest(source) == args.archive_sha256.lower(), "ZIP checksum mismatch")
        else:
            print("Legacy archive: no external ZIP checksum. Checking dump and media only.")
        with zipfile.ZipFile(source) as archive:
            require(len(set(archive.namelist())) == len(archive.infolist()), "Duplicate entries")
            manifest = json.loads(archive.read("manifest.json"))
            with archive.open("database.dump") as src, dump.open("xb") as dest:
                shutil.copyfileobj(src, dest)
            with dump.open("rb") as src:
                require(digest(src) == args.dump_sha256.lower() == manifest["databaseDumpSha256"].lower(),
                        "Database checksum mismatch")
            hashes = restore_media(archive, folder / "media")
            require(len(hashes) == manifest["fileCount"], "Media count mismatch")
            print("Restored media files:", len(hashes))

    password = secrets.token_hex(32)
    container = docker("run", "--rm", "-d", "--pull=never", "--network=none",
                       "--memory=768m", "--cpus=1", "--tmpfs", "/var/lib/postgresql/data:size=512m",
                       "-e", "POSTGRES_USER=mas", "-e", "POSTGRES_PASSWORD", "postgres:17-alpine",
                       env={**os.environ, "POSTGRES_PASSWORD": password})
    try:
        # The entrypoint starts a temporary socket-only server while initializing.
        docker("exec", container, "timeout", "45", "sh", "-c",
               "until pg_isready -h 127.0.0.1 -U mas -d mas -q; do sleep 1; done")
        if args.roles_init:
            # Roles are cluster-wide. Keep initial default grants in the scratch database.
            # New restore databases receive their ACLs exclusively from the trusted dump.
            script = 'psql() { command psql -v ON_ERROR_STOP=1 "$@"; }\n' + args.roles_init.read_text(encoding="utf-8")
            docker("exec", "-i", "-e", "POSTGRES_DB=mas", "-e", "APP_DB_PASSWORD", container, "bash",
                   input=script.encode(), env={**os.environ, "APP_DB_PASSWORD": secrets.token_hex(32)})
        snapshot = read_snapshot(container, "scheduled", args.roles_init, dump)
        migrations = {m for entries in manifest["migrations"].values() for m in entries}
        require(migrations <= snapshot[0], "Manifest migrations missing in database")
        require(snapshot[1] <= hashes.keys(), "Missing scheduled media references")
        expected = set()
        if args.rollback_dir:
            expected = compare_release(container, args.rollback_dir, snapshot, hashes, args.roles_init)
        if args.migrate_image:
            migrate_copy(container, password, args.migrate_image, snapshot, expected, args.roles_init)
    finally:
        docker("rm", "-f", container)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dump-sha256", required=True)
    parser.add_argument("--archive-sha256")
    parser.add_argument("--rollback-dir", type=Path)
    parser.add_argument("--roles-init", type=Path, help="Trusted 010-runtime-roles.sh to also restore ownership and grants")
    parser.add_argument("--migrate-image", help="Trusted local API image for the optional isolated upgrade")
    start = time.monotonic()
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="mas-drill-") as work:
        drill(parser.parse_args(), Path(work))
    print("Restore OK, isolated resources removed, seconds:", round(time.monotonic() - start, 1))
