#!/usr/bin/env bash
# Copies the Mohamed Ali daily backups off the server to Google Drive, encrypted (rclone crypt), and keeps 30 days there.
# The API writes one zip a day to $BACKUP_DIR (03:00 Cairo by default); cron runs this an hour later:
#   30 4 * * * /srv/mas/app/deploy/offsite-backup.sh >> /srv/mas/offsite-backup.log 2>&1
# Needs rclone with a crypt remote "masbackup" over a Google Drive remote (docs/11-launch-runbook.md).
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/srv/mas/backups}"
REMOTE="${MAS_BACKUP_REMOTE:-masbackup:}"
KEEP_DAYS="${MAS_BACKUP_KEEP_DAYS:-30}"

echo "$(date -Is) copying new backups to $REMOTE"
# Only finished archives (the API writes .tmp first, then renames).
rclone copy "$BACKUP_DIR" "$REMOTE" --include "mas-backup-*.zip" --max-age 72h --immutable
rclone delete "$REMOTE" --include "mas-backup-*.zip" --min-age "${KEEP_DAYS}d"

newest=$(rclone lsf "$REMOTE" --include "mas-backup-*.zip" | sort | tail -n 1)
if [[ -z "$newest" ]]; then
  echo "$(date -Is) ERROR: no backup on $REMOTE" >&2
  exit 1
fi
echo "$(date -Is) done, newest off-host backup: $newest"
