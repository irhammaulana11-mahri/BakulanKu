#!/usr/bin/env bash
# Puts a backup back OVER the live database: sudo /opt/bakulanku/src/deploy/restore.sh NAMA.dump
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
echo "Selesai dipulihkan."
