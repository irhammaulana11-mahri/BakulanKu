#!/usr/bin/env bash
# Every minute (systemd timer). Starts the scheduled backups: the hours the admin chose in the menu (table pengaturan_cadangan, WIB).
# Each run also tells the menu that the scheduler is alive, how much disk is free and how big the database is.
# The settings row is data, not trusted: anything that is not an exact "HH:MM" list leaves the run doing nothing but the report.
# A slot that came while the server was off is caught up once, by one backup. A failed attempt is not repeated every minute: the slot
# counts as tried (its failed row is in the history).
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
[ -n "${BK_SKIP_MOUNT_CHECK:-}" ] || { need_root; mountpoint -q /srv/data || exit 0; }
now=${BK_NOW:-$(date +%s)}
state="$DATA_DIR/backup/.last-scheduled-slot"
mkdir -p "$DATA_DIR/backup"

free=$(df -B1 --output=avail "$DATA_DIR/backup" 2>/dev/null | tail -1 | tr -d ' ' || true)
[[ $free =~ ^[0-9]+$ ]] || free=
size=$(db_sql "select pg_database_size(current_database())" | head -1)
[[ $size =~ ^[0-9]+$ ]] || size=
db_sql "update pengaturan_cadangan set penjadwal_hidup_pada = now(), ruang_disk_bebas_bytes = nullif(:'free', '')::bigint, ukuran_database_bytes = nullif(:'size', '')::bigint where id = 1" \
  -v "free=$free" -v "size=$size" > /dev/null

row=$(db_sql "select aktif::text, array_to_string(jam_jalan, ',') from pengaturan_cadangan where id = 1" | head -1)
[[ $row =~ ^(true|false)\|((([01][0-9]|2[0-3]):[0-5][0-9])(,([01][0-9]|2[0-3]):[0-5][0-9]){0,5})$ ]] || exit 0
[ "${BASH_REMATCH[1]}" = true ] || exit 0
IFS=, read -ra hours <<< "${BASH_REMATCH[2]}"

# The newest slot that is not in the future: the hours of today and of yesterday (WIB), the latest one that has passed.
latest=0
for back in 0 86400; do
  date_wib=$(TZ=Asia/Jakarta date -d "@$((now - back))" +%F)
  for hour in "${hours[@]}"; do
    slot=$(TZ=Asia/Jakarta date -d "$date_wib $hour" +%s)
    [ "$slot" -le "$now" ] && [ "$slot" -gt "$latest" ] && latest=$slot
  done
done
[ "$latest" -gt 0 ] || exit 0

last=$(cat "$state" 2>/dev/null || true)
if ! [[ $last =~ ^[0-9]+$ ]]; then
  # First run after the schedule came to live: the slot that just passed is not made up for.
  echo "$latest" > "$state"
  exit 0
fi
[ "$latest" -gt "$last" ] || exit 0
# Something is waiting or running (a request from the menu, or a pre-migration backup): try again next minute.
open=$(db_sql "select count(*) from cadangan_database where status in ('diminta', 'berjalan')" | head -1)
[ "$open" = 0 ] || exit 0
echo "$latest" > "$state"
BK_BACKUP_KIND=harian ${BK_BACKUP_COMMAND:-./backup.sh}
