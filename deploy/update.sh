#!/usr/bin/env bash
# First start and every later release: sudo /var/www/bakulanku/src/deploy/update.sh
# Fetch the code first (see README). The new release is built beside the running one; only when it is built,
# the database backed up and migrated, does the application switch to it.
# The whole script is one block so that replacing this file while it runs cannot change what runs.
{
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
need_root
umask 022
for key in WA_WAZAP_TOKEN WA_WAZAP_SESSION_ID; do
  [ -n "$(env_value $key "$ETC_DIR/app.env")" ] || die "isi $key di $ETC_DIR/app.env"
done

# pnpm of the version this project names, kept to ourselves: other applications on the server are not touched.
pnpm_version=$(cd "$SRC_DIR" && node -p 'require("./package.json").packageManager.split("@")[1]')
tools="$BUILD_HOME/pnpm-$pnpm_version"
pnpm="$tools/node_modules/.bin/pnpm"
# A clean environment: the build never sees a production secret.
build() { as_build env -i PATH="$tools/node_modules/.bin:$PATH" HOME="$BUILD_HOME" "$@"; }
[ -x "$pnpm" ] || build npm install --prefix "$tools" --no-audit --no-fund "pnpm@$pnpm_version"

release="$RELEASES_DIR/$(date +%Y%m%d-%H%M%S)"
install -d -m 755 -o "$BUILD_USER" -g "$BUILD_USER" "$release"
# A release that never goes live is removed, so it cannot push a good one out of the three that are kept.
trap 'rm -rf -- "$release"' EXIT
build rsync -a --exclude=.git --exclude=node_modules --exclude=.next --exclude=dist --exclude=.turbo "$SRC_DIR/" "$release/"
cd "$release"
# Copies, not hard links: handing the release to root must not change the build user's package store.
build "$pnpm" install --frozen-lockfile --package-import-method=copy
# API_INTERNAL_URL and NEXT_PUBLIC_MAPTILER_KEY are fixed into the web build (Next.js only reads NEXT_PUBLIC_* at build
# time). The MapTiler key is a browser-exposed, domain-restricted key, not a secret; empty shows a plain "map unavailable"
# message instead of a broken map (apps/web/src/lib/map-tiles.ts).
build API_INTERNAL_URL="http://127.0.0.1:$API_PORT" NEXT_PUBLIC_MAPTILER_KEY="$(env_value NEXT_PUBLIC_MAPTILER_KEY "$ETC_DIR/app.env")" "$pnpm" build
chown -R -h root:root "$release"
# The only thing the running application may write inside its code.
rm -rf "$release/apps/web/.next/cache"
install -d -m 750 -o "$APP_USER" -g "$APP_USER" "$release/apps/web/.next/cache"

BK_BACKUP_KIND=sebelum_migrasi "$SRC_DIR/deploy/backup.sh"
# The old release keeps running during the migration. Only the table owner's address goes along.
( load_env "$ETC_DIR/migrate.env"; cd "$release/packages/db" && as_build env HOME="$BUILD_HOME" node --import tsx src/migrate.ts )

ln -sfn "$release" "$APP_DIR.new"
mv -T "$APP_DIR.new" "$APP_DIR"
trap - EXIT
systemctl enable --quiet bakulanku-api bakulanku-web bakulanku-worker
systemctl restart bakulanku-api bakulanku-web bakulanku-worker
# Units added after the first setup (the admin's backup menu) are installed here too.
# The fixed three-times-a-day timer is replaced by one that follows the hours chosen in the menu (backup-scheduled.sh).
systemctl disable --now bakulanku-backup.timer 2>/dev/null || true
rm -f /etc/systemd/system/bakulanku-backup.timer /etc/systemd/system/bakulanku-backup.service
for unit_file in "$SRC_DIR"/deploy/systemd/bakulanku-backup-request.service "$SRC_DIR"/deploy/systemd/bakulanku-backup-request.timer \
  "$SRC_DIR"/deploy/systemd/bakulanku-backup-scheduled.service "$SRC_DIR"/deploy/systemd/bakulanku-backup-scheduled.timer; do install_unit "$unit_file"; done
systemctl daemon-reload
systemctl enable --quiet --now bakulanku-backup-scheduled.timer bakulanku-check.timer bakulanku-backup-request.timer
for _ in $(seq 30); do
  curl -fsS -o /dev/null "http://127.0.0.1:$API_PORT/health/ready" 2>/dev/null \
    && curl -fsS -o /dev/null "http://127.0.0.1:$WEB_PORT/" 2>/dev/null && break
  sleep 1
done
BK_NO_ALERT=1 "$SRC_DIR/deploy/check.sh" || die "layanan belum sehat; lihat: journalctl -u 'bakulanku-*' -n 50"
# The three newest releases are kept.
find "$RELEASES_DIR" -mindepth 1 -maxdepth 1 -type d -name '2*' | sort -r | tail -n +4 | xargs -r rm -rf --
# The release is healthy: the pre-migration backups of earlier releases are no longer needed, only the newest stays.
"$SRC_DIR/deploy/prune-backups.sh" || echo "Peringatan: cadangan lama tidak dirapikan (tidak mengganggu rilis)."
echo "Rilis $(git -C "$SRC_DIR" rev-parse --short HEAD) berjalan."
exit
}
