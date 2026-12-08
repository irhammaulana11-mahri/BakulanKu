#!/usr/bin/env bash
# First start and every later release: sudo /opt/bakulanku/src/deploy/update.sh
# Fetch the code first (see README), then this builds, backs up, migrates, restarts and checks.
# The whole script is one block so that replacing this file while it runs cannot change what runs.
{
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
need_root
load_env "$ETC_DIR/app.env"
[ -n "${WA_WAZAP_TOKEN:-}" ] && [ -n "${WA_WAZAP_SESSION_ID:-}" ] || die "isi WA_WAZAP_TOKEN dan WA_WAZAP_SESSION_ID di $ETC_DIR/app.env"

pnpm_version=$(cd "$SRC_DIR" && node -p 'require("./package.json").packageManager.split("@")[1]')
command -v pnpm >/dev/null || npm install -g "pnpm@$pnpm_version"
sync_code
cd "$APP_DIR"
# A clean environment: the build must not see production secrets. API_INTERNAL_URL is fixed into the web build.
as_app env -i PATH="$PATH" HOME="$APP_DIR" pnpm install --frozen-lockfile
as_app env -i PATH="$PATH" HOME="$APP_DIR" API_INTERNAL_URL="http://127.0.0.1:$API_PORT" pnpm build

"$SRC_DIR/deploy/backup.sh"
( load_env "$ETC_DIR/migrate.env"; as_app env HOME="$APP_DIR" pnpm --filter @bakulanku/db migrate )

systemctl enable --quiet bakulanku-api bakulanku-web bakulanku-worker
systemctl restart bakulanku-api bakulanku-web bakulanku-worker
systemctl enable --quiet --now bakulanku-backup.timer bakulanku-check.timer
for _ in $(seq 30); do
  curl -fsS -o /dev/null "http://127.0.0.1:$API_PORT/health/ready" 2>/dev/null \
    && curl -fsS -o /dev/null "http://127.0.0.1:$WEB_PORT/" 2>/dev/null && break
  sleep 1
done
BK_NO_ALERT=1 "$SRC_DIR/deploy/check.sh" || die "layanan belum sehat; lihat: journalctl -u 'bakulanku-*' -n 50"
echo "Rilis $(git -C "$SRC_DIR" rev-parse --short HEAD) berjalan."
exit
}
