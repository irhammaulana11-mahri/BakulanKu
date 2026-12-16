#!/usr/bin/env bash
# Every 10 seconds (systemd timer). Carries out the backup an admin asked for in the app (menu Pencadangan): the app only adds a row
# with status 'diminta'; the dump is made here, by root, so the application never gets a way to read or write the backup folder.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
need_root
# A check of a backup asked for in the menu goes first: it is quick, and a backup request below may keep this run busy for a while.
./verify-backup.sh || true
sql() { printf '%s\n' "$1" | as_postgres psql -qAt -v ON_ERROR_STOP=1 "$DB_NAME" 2>/dev/null || true; }
# A backup that was cut off (server restart, killed process) must not block the next request forever.
sql "update cadangan_database set status = 'gagal', selesai_pada = now(), galat = 'pencadangan terhenti sebelum selesai' where status = 'berjalan' and mulai_pada < now() - interval '2 hours'" > /dev/null
id=$(sql "select id from cadangan_database where status = 'diminta' order by diminta_pada limit 1" | head -1)
[ -n "$id" ] || exit 0
[[ $id =~ ^[0-9a-f-]{36}$ ]] || exit 0
BK_BACKUP_KIND=manual BK_BACKUP_REQUEST_ID=$id ./backup.sh
