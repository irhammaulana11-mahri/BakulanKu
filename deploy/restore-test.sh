#!/usr/bin/env bash
# Proves the newest backup can be restored: sudo /var/www/bakulanku/src/deploy/restore-test.sh
# Restores into a separate database, counts what came back, and removes it. The live database is not touched.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
[ -n "${BK_SKIP_MOUNT_CHECK:-}" ] || need_root
latest=$(ls -1 "$DATA_DIR"/backup/db/*.dump 2>/dev/null | sort | tail -1)
[ -n "$latest" ] || die "belum ada backup"
trial="${DB_NAME}_uji_pulih"
cleanup() { as_postgres dropdb --if-exists "$trial"; }
trap cleanup EXIT
cleanup
as_postgres createdb "$trial"
as_postgres pg_restore --exit-on-error -d "$trial" < "$latest"
echo "Backup $(basename "$latest") bisa dipulihkan. Isinya:"
as_postgres psql -d "$trial" -tAF ': ' -c "
  select 'toko', count(*) from toko union all select 'pengguna', count(*) from pengguna
  union all select 'pesanan', count(*) from pesanan union all select 'catatan kas', count(*) from kas"
