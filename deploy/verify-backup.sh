#!/usr/bin/env bash
# Called every 10 seconds by backup-request.sh. Checks the backup the admin asked to verify in the menu (cadangan_database.verifikasi_status =
# 'diminta'): the file is there, has the size that was recorded, has the checksum that was recorded (backups made before checksums
# existed are not checked for it, and the note says so), and pg_restore can read its table of contents. It restores nothing.
# The result and a short note go back to the row. The names come from the table, so only a file a backup really made is opened.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
[ -n "${BK_SKIP_MOUNT_CHECK:-}" ] || need_root
# A check that was cut off (server restart, killed process) must not block the next one forever.
db_sql "update cadangan_database set verifikasi_status = 'gagal', verifikasi_pada = now(), verifikasi_catatan = 'Pemeriksaan terhenti sebelum selesai.' where verifikasi_status = 'berjalan' and verifikasi_pada < now() - interval '2 hours'" > /dev/null
row=$(db_sql "select id, coalesce(nama_berkas, ''), coalesce(ukuran_bytes, -1), coalesce(sha256, '') from cadangan_database where verifikasi_status = 'diminta' order by diminta_pada desc limit 1" | head -1)
[ -n "$row" ] || exit 0
IFS='|' read -r id name size sha <<< "$row"
[[ $id =~ ^[0-9a-f-]{36}$ ]] || exit 0
db_sql "update cadangan_database set verifikasi_status = 'berjalan', verifikasi_pada = now() where id = :'rid'" -v "rid=$id" > /dev/null

finish() { db_sql "update cadangan_database set verifikasi_status = :'result', verifikasi_pada = now(), verifikasi_catatan = :'note' where id = :'rid'" -v "rid=$id" -v "result=$1" -v "note=$2" > /dev/null; echo "Pemeriksaan $name: $1. $2"; exit 0; }
[[ $name =~ ^$DB_NAME-[0-9]{8}-[0-9]{6}\.dump$ ]] || finish gagal "Nama berkas tidak dikenal."
file="$DATA_DIR/backup/db/$name"
[ -f "$file" ] || finish gagal "Berkas tidak ada di server."
actual=$(stat -c %s "$file")
if [[ $size =~ ^[0-9]+$ ]] && [ "$actual" != "$size" ]; then finish gagal "Ukuran berkas ($actual byte) tidak sama dengan yang tercatat ($size byte)."; fi
checked="Ukuran dan isi cocok."
if [ -n "$sha" ]; then
  [ "$(sha256sum "$file" | cut -d' ' -f1)" = "$sha" ] || finish gagal "Checksum berkas berubah sejak dibuat."
  checked="Ukuran, checksum, dan isi cocok."
fi
as_postgres pg_restore --list < "$file" > /dev/null 2>&1 || finish gagal "Isi berkas tidak bisa dibaca oleh pg_restore."
[ -n "$sha" ] || checked="$checked Checksum tidak dicek (dibuat sebelum ada checksum)."
finish lolos "$checked"
