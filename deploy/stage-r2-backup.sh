#!/usr/bin/env bash
# One encrypted, immutable backup rehearsal. No scheduling, deletion or retention changes.
set -euo pipefail
umask 077
source_dir="${BACKUP_DIR:?Set BACKUP_DIR to the verified archive folder}"
remote="${MAS_R2_CRYPT_REMOTE:?Set MAS_R2_CRYPT_REMOTE to a dedicated crypt remote, including the colon}"
[[ "$remote" =~ ^[A-Za-z0-9_-]+:$ ]] || { echo 'Expected a named crypt remote' >&2; exit 2; }
[[ -d "$source_dir" ]] || { echo 'Missing backup directory' >&2; exit 2; }
if ! rclone listremotes --long | awk -v target="$remote" '$1 == target && $2 == "crypt" { ok=1 } END { exit !ok }'; then
  echo 'Refusing to publish without a crypt remote' >&2
  exit 2
fi

name="${1:?Pass the filename of the completed backup}"
expected="${2:?Pass archive_sha256 from the successful backup run}"
[[ "$name" =~ ^mas-backup-[0-9]{8}-[0-9]{6}Z(-[0-9a-f]{32})?\.zip$ && "$expected" =~ ^[a-f0-9]{64}$ ]] || exit 2
file="$source_dir/$name"
[[ -s "$file" && ! -L "$file" ]] || { echo 'Missing regular archive' >&2; exit 2; }
actual=$(sha256sum < "$file" | awk '{print $1}')
[[ "$expected" == "$actual" ]] || { echo 'Source archive digest mismatch' >&2; exit 1; }
rclone copyto "$file" "$remote$name" --immutable
restored=$(rclone cat "$remote$name" | sha256sum | awk '{print $1}')
[[ "$expected" == "$restored" ]] || { echo 'Offsite archive digest mismatch' >&2; exit 1; }
printf 'Verified encrypted copy of %s\n' "$name"
