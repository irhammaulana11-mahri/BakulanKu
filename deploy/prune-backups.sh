#!/usr/bin/env bash
# After a release is running and healthy (update.sh): removes the pre-migration backups older than the newest one. A pre-migration
# backup only serves to undo that one migration, so once a later release took its own, the earlier ones are redundant.
# Daily and requested backups are never touched here (they have their own 30 days, backup.sh). The history rows stay.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
[ -n "${BK_SKIP_MOUNT_CHECK:-}" ] || need_root
# Names come from the history table, so only a file that a backup really made can be removed, and only the pre-migration ones.
names=$(printf '%s\n' "select nama_berkas from cadangan_database where jenis = 'sebelum_migrasi' and status = 'berhasil' and nama_berkas is not null order by selesai_pada desc, mulai_pada desc offset 1" \
  | as_postgres psql -qAt -v ON_ERROR_STOP=1 "$DB_NAME" 2>/dev/null || true)
removed=0
while IFS= read -r name; do
  [[ $name =~ ^$DB_NAME-([0-9]{8}-[0-9]{6})\.dump$ ]] || continue
  stamp=${BASH_REMATCH[1]}
  for file in "$DATA_DIR/backup/db/$name" "$DATA_DIR/backup/config/etc-$stamp.tar.gz"; do
    if [ -f "$file" ]; then rm -f -- "$file"; removed=$((removed + 1)); fi
  done
  db_sql "update cadangan_database set berkas_dihapus_pada = now() where berkas_dihapus_pada is null and nama_berkas = :'name'" -v "name=$name" > /dev/null
done <<< "$names"
echo "Cadangan sebelum migrasi yang lebih lama dihapus: $removed berkas."
