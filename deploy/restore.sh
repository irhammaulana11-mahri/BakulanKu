#!/usr/bin/env bash
# Puts a backup back OVER the live database: sudo /var/www/bakulanku/src/deploy/restore.sh NAMA.dump
# What was recorded after that backup is lost. The present state is backed up first.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
need_root
name=${1:-}
file="$DATA_DIR/backup/db/$(basename -- "$name")"
[ -n "$name" ] && [ -f "$file" ] || die "pakai: restore.sh NAMA.dump — yang ada: $(ls "$DATA_DIR/backup/db" | tr '\n' ' ')"
read -r -p "Database $DB_NAME akan DITIMPA dengan $(basename "$file"). Ketik 'pulihkan' untuk lanjut: " answer
[ "$answer" = pulihkan ] || die "dibatalkan"
systemctl stop bakulanku-api bakulanku-worker
# Whatever happens next, the application comes back up. A failed restore changes nothing (single transaction).
trap 'systemctl start bakulanku-api bakulanku-worker' EXIT
./backup.sh
as_postgres pg_restore --clean --if-exists --exit-on-error --single-transaction -d "$DB_NAME" < "$file"
# Photos that the restored database knows but the folder lacks (a disk was replaced): copy back what is missing, never overwrite.
if [ -d "$DATA_DIR/backup/foto" ]; then
  install -d -m 750 -o "$APP_USER" -g "$APP_USER" "$DATA_DIR/foto"
  cp -a -n "$DATA_DIR/backup/foto/." "$DATA_DIR/foto/"
  chown -R "$APP_USER:$APP_USER" "$DATA_DIR/foto"
  # cp -a copied the mode of the backup folder onto this one.
  chmod 750 "$DATA_DIR/foto"
fi
echo "Selesai dipulihkan."
