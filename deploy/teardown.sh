#!/usr/bin/env bash
# Removes what setup.sh and update.sh installed, for a temporary staging (for example on a dev PC during a pentest):
#   sudo /var/www/bakulanku/src/deploy/teardown.sh [--yes]
# Removes: the three services and timers, the nginx site, the application database and its five roles, the Redis database
# of this app, /var/www/bakulanku (releases, build home, app link), /etc/bakulanku and the system users.
# Keeps: PostgreSQL itself, Redis itself, nginx, Node, other databases and sites, the git checkout in /var/www/bakulanku/src,
# and the backups in $DATA_DIR/backup (delete those by hand once nobody needs them; they hold real data).
# Asks first. It refuses to touch a database whose name is not the one this install created.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
need_root
[ -e "$ETC_DIR/app.env" ] || die "$ETC_DIR/app.env tidak ada: tidak ada pemasangan BakulanKu untuk dihapus"

redis_url=$(env_value REDIS_URL "$ETC_DIR/app.env")
redis_db=${redis_url##*/}
[[ $redis_db =~ ^[0-9]+$ ]] || die "nomor database Redis tidak terbaca dari app.env"

echo "Akan dihapus:"
echo "  layanan dan timer bakulanku-*, situs nginx bakulanku"
echo "  database PostgreSQL '$DB_NAME' (port $DB_PORT) dan role bakulanku_*"
echo "  database Redis nomor $redis_db (SELURUH isinya)"
echo "  $BASE_DIR kecuali src, $ETC_DIR, pengguna sistem $APP_USER $WORKER_USER $BUILD_USER"
echo "Tidak dihapus: PostgreSQL, Redis, nginx, Node, backup di $DATA_DIR/backup, dan kode di $SRC_DIR."
if [ "${1:-}" != "--yes" ]; then
  read -r -p "Ketik nama database ($DB_NAME) untuk melanjutkan: " answer
  [ "$answer" = "$DB_NAME" ] || die "dibatalkan"
fi

for unit in api web worker; do systemctl disable --now "bakulanku-$unit" 2>/dev/null || true; done
for timer in backup backup-scheduled backup-request check; do systemctl disable --now "bakulanku-$timer.timer" 2>/dev/null || true; done
rm -f /etc/systemd/system/bakulanku-*.service /etc/systemd/system/bakulanku-*.timer
systemctl daemon-reload

rm -f /etc/nginx/sites-enabled/bakulanku /etc/nginx/sites-available/bakulanku
nginx -t && systemctl reload nginx

as_postgres psql -q -c "DROP DATABASE IF EXISTS \"$DB_NAME\" WITH (FORCE)"
for role in bakulanku_api bakulanku_worker bakulanku_app bakulanku_worker_fn bakulanku_owner; do
  as_postgres psql -q -c "DROP ROLE IF EXISTS $role"
done

redis-cli -n "$redis_db" flushdb >/dev/null

# Everything under BASE_DIR except the checkout, which is the operator's and may be a working copy.
find "$BASE_DIR" -mindepth 1 -maxdepth 1 ! -name src -exec rm -rf {} +
rm -rf "$ETC_DIR"
for user in "$APP_USER" "$WORKER_USER" "$BUILD_USER"; do id "$user" >/dev/null 2>&1 && userdel "$user" || true; done

echo "Selesai. Sisa yang perlu diurus sendiri:"
echo "  - backup di $DATA_DIR/backup (berisi data nyata; hapus bila tidak dibutuhkan)"
echo "  - hostname di Cloudflare Tunnel atau DNS yang tadi dibuat untuk staging"
echo "  - $SRC_DIR bila tidak dipakai lagi"
