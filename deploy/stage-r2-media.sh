#!/usr/bin/env bash
# Staging only. Preserve application keys under a fresh prefix in a non-public test bucket.
set -euo pipefail
umask 077
root="${MAS_MEDIA_ROOT:?Set the local media directory}"
target="${MAS_R2_MEDIA_STAGE:?Set a dedicated s3 remote:bucket/staging/run-id}"
[[ -d "$root" && ! -L "$root" ]] || exit 2
[[ "$target" =~ ^([A-Za-z0-9_-]+):[a-z0-9-]+/staging/[a-zA-Z0-9_-]+$ ]] || exit 2
remote="${BASH_REMATCH[1]}:"
if ! rclone listremotes --long | awk -v target="$remote" '$1 == target && $2 == "s3" { ok=1 } END { exit !ok }'; then
  echo 'A dedicated S3 staging remote is required' >&2
  exit 2
fi
list=$(mktemp)
trap 'rm -f -- "$list"' EXIT
# Exact layouts emitted by LocalCatalogMediaStorage. Never include originals, avatars or private areas.
(
  cd "$root"
  find . -type f -name '*.webp' -print0 |
    while IFS= read -r -d '' path; do
      key=${path#./}
      if [[ "$key" =~ ^(products|categories|brands|banners|content)/[0-9a-f]{32}/[0-9a-f]{32}(-thumb)?\.webp$ ||
            "$key" =~ ^settings/(store|watermark)/[0-9a-f]{32}\.webp$ ]]; then
        printf '%s\n' "$key"
      fi
    done
) > "$list"
[[ -s "$list" ]] || { echo 'No matching public images' >&2; exit 1; }
printf 'Eligible files: %s\n' "$(wc -l < "$list")"
case "${1:-plan}" in
  plan) exit 0 ;;
  stage) ;;
  *) echo 'Use plan or stage' >&2; exit 2 ;;
esac
rclone copy "$root" "$target" --files-from-raw "$list" --immutable --no-traverse
rclone check "$root" "$target" --files-from-raw "$list" --download --one-way
