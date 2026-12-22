#!/bin/sh
# Configure only on the MAS Certbot lineage. Do not install as a global renewal hook.
set -eu
test "${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/mohamedalistore.com || exit 0
/usr/sbin/nginx -t
/usr/bin/systemctl reload nginx
