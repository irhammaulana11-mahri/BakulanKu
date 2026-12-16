#!/usr/bin/env bash
# Three times a day (systemd timer) and before every migration, on the data disk. Older ones are thinned out by rotate-backups.sh.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
[ -n "${BK_SKIP_MOUNT_CHECK:-}" ] || { need_root; mountpoint -q /srv/data || die "/srv/data tidak ter-mount"; }
umask 077

# History for the admin's backup menu (table cadangan_database). Best effort: the table may not exist yet, and a missing history row
# must never stop a backup. BK_BACKUP_REQUEST_ID is set by backup-request.sh for a backup the admin asked for in the app.
kind=${BK_BACKUP_KIND:-harian}
case $kind in harian|manual|sebelum_migrasi) ;; *) die "BK_BACKUP_KIND tidak dikenal: $kind" ;; esac
request_id=${BK_BACKUP_REQUEST_ID:-}
[ -z "$request_id" ] || [[ $request_id =~ ^[0-9a-f-]{36}$ ]] || die "BK_BACKUP_REQUEST_ID tidak valid"
history() { printf '%s\n' "$1" | as_postgres psql -qAt -v ON_ERROR_STOP=1 "${@:2}" "$DB_NAME" 2>/dev/null || true; }
if [ -n "$request_id" ]; then
  row_id=$request_id
  history "update cadangan_database set status = 'berjalan', mulai_pada = now() where id = :'rid'" -v "rid=$row_id" > /dev/null
else
  row_id=$(history "insert into cadangan_database (jenis, status, mulai_pada) values (:'kind', 'berjalan', now()) returning id" -v "kind=$kind" | head -1)
fi
[[ $row_id =~ ^[0-9a-f-]{36}$ ]] || row_id=
finish() {
  local code=$?
  [ -n "$row_id" ] && [ "$code" -ne 0 ] || return 0
  history "update cadangan_database set status = 'gagal', selesai_pada = now(), galat = :'err' where id = :'rid'" \
    -v "rid=$row_id" -v "err=pencadangan gagal (kode $code), lihat jurnal layanan di server" > /dev/null
}
trap finish EXIT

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
# Only now, with the new dump written and read back: thin out the older ones (see rotate-backups.sh for what stays).
./rotate-backups.sh
if [ -n "$row_id" ]; then
  # Written first and on its own: the column exists only after the migration of this release, and a failed update must not
  # leave the row without its result (the pre-migration backup of that migration runs before the column exists).
  history "update cadangan_database set sha256 = :'sha' where id = :'rid'" -v "rid=$row_id" -v "sha=$(sha256sum "$out" | cut -d' ' -f1)" > /dev/null
  history "update cadangan_database set status = 'berhasil', selesai_pada = now(), ukuran_bytes = :size, nama_berkas = :'name' where id = :'rid'" \
    -v "rid=$row_id" -v "size=$(stat -c %s "$out")" -v "name=$(basename "$out")" > /dev/null
fi
echo "Backup: $out"
