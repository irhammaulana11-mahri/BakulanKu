#!/usr/bin/env bash
# Daily (systemd timer) and before every migration. Kept 30 days, on the data disk.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
[ -n "${BK_SKIP_MOUNT_CHECK:-}" ] || { need_root; mountpoint -q /srv/data || die "/srv/data tidak ter-mount"; }
umask 077
stamp=$(date +%Y%m%d-%H%M%S)
out="$DATA_DIR/backup/db/$DB_NAME-$stamp.dump"
# Written under another name first, so a half-finished dump is never mistaken for a backup.
as_postgres pg_dump -Fc "$DB_NAME" > "$out.part"
as_postgres pg_restore --list < "$out.part" > /dev/null || die "hasil dump tidak bisa dibaca"
mv "$out.part" "$out"
# Without these secrets a restored database cannot be used (admin keys are encrypted with one of them).
if [ -d "$ETC_DIR" ]; then
  tar -czf "$DATA_DIR/backup/config/etc-$stamp.tar.gz" -C "$ETC_DIR" .
fi
# Photos never change once written (a new photo is a new file), so copying what is not there yet is a complete, cheap mirror. A photo
# that was removed stays in the mirror: harmless, and it keeps every older database dump restorable with its files.
if [ -d "$DATA_DIR/foto" ]; then
  install -d -m 700 "$DATA_DIR/backup/foto"
  cp -a -n "$DATA_DIR/foto/." "$DATA_DIR/backup/foto/"
fi
find "$DATA_DIR/backup" -type f \( -name '*.dump' -o -name '*.tar.gz' -o -name '*.part' \) -mtime +30 -delete
echo "Backup: $out"
