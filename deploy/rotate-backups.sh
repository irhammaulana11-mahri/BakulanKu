#!/usr/bin/env bash
# Called by backup.sh only after the new dump was written and read back, so an older backup is never removed for a failed one.
# Keeps: every backup of the last 3 days; then the newest of each day up to 14 days; then the newest of each week up to 8 weeks
# more; and always the 2 newest, whatever their age. The rest goes, with its matching configuration copy (etc-<stamp>.tar.gz).
# Photos (backup/foto) are a mirror that only grows and are not touched here. BK_NOW (epoch seconds) is for a rehearsal.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
[ -n "${BK_SKIP_MOUNT_CHECK:-}" ] || need_root
now=${BK_NOW:-$(date +%s)}
KEEP_ALL_DAYS=3
KEEP_DAILY_UNTIL=17
KEEP_WEEKLY_UNTIL=73
KEEP_LATEST=2
# What the admin chose in the menu (table pengaturan_cadangan). The row is data, not trusted: anything outside the limits the table itself
# enforces (or a table that is not there yet, as during the first migration) leaves the defaults above.
chosen=$(db_sql "select simpan_semua_hari, simpan_harian_hari, simpan_mingguan_hari, simpan_terbaru from pengaturan_cadangan where id = 1" | head -1)
if [[ $chosen =~ ^([0-9]{1,3})\|([0-9]{1,3})\|([0-9]{1,3})\|([0-9]{1,3})$ ]]; then
  a=$((10#${BASH_REMATCH[1]})); b=$((10#${BASH_REMATCH[2]})); c=$((10#${BASH_REMATCH[3]})); d=$((10#${BASH_REMATCH[4]}))
  if [ "$a" -ge 1 ] && [ "$a" -le 30 ] && [ "$b" -ge 3 ] && [ "$b" -le 90 ] && [ "$b" -gt "$a" ] \
     && [ "$c" -ge 14 ] && [ "$c" -le 365 ] && [ "$c" -gt "$b" ] && [ "$d" -ge 2 ] && [ "$d" -le 20 ]; then
    KEEP_ALL_DAYS=$a; KEEP_DAILY_UNTIL=$b; KEEP_WEEKLY_UNTIL=$c; KEEP_LATEST=$d
  fi
fi
dir=$DATA_DIR/backup/db

declare -A seen_day seen_week
kept=0
removed=0
removed_names=()
# Newest first: the first backup met for a day or a week is its newest.
while IFS= read -r file; do
  name=$(basename "$file")
  [[ $name =~ ^$DB_NAME-([0-9]{8})-([0-9]{6})\.dump$ ]] || continue
  day=${BASH_REMATCH[1]}
  stamp=${day}-${BASH_REMATCH[2]}
  taken=$(date -d "${day:0:4}-${day:4:2}-${day:6:2} ${BASH_REMATCH[2]:0:2}:${BASH_REMATCH[2]:2:2}:${BASH_REMATCH[2]:4:2}" +%s)
  age=$(( (now - taken) / 86400 ))
  keep=no
  if [ "$kept" -lt "$KEEP_LATEST" ]; then keep=yes
  elif [ "$age" -lt "$KEEP_ALL_DAYS" ]; then keep=yes
  elif [ "$age" -lt "$KEEP_DAILY_UNTIL" ]; then
    if [ -z "${seen_day[$day]:-}" ]; then keep=yes; fi
  elif [ "$age" -lt "$KEEP_WEEKLY_UNTIL" ]; then
    week=$(date -d "${day:0:4}-${day:4:2}-${day:6:2}" +%G-%V)
    if [ -z "${seen_week[$week]:-}" ]; then keep=yes; fi
  fi
  # The first of a day or week met on the way is the newest of it, whether it was kept for that or for being recent.
  seen_day[$day]=1
  seen_week[$(date -d "${day:0:4}-${day:4:2}-${day:6:2}" +%G-%V)]=1
  if [ "$keep" = yes ]; then
    kept=$((kept + 1))
  else
    rm -f -- "$file" "$DATA_DIR/backup/config/etc-$stamp.tar.gz"
    removed=$((removed + 1))
    removed_names+=("$name")
  fi
done < <(find "$dir" -maxdepth 1 -type f -name "$DB_NAME-*.dump" 2>/dev/null | sort -r)
# The menu shows which backups still have their file: mark the rows of the ones removed. The names matched the pattern above, so they are safe.
if [ "${#removed_names[@]}" -gt 0 ]; then
  list=$(printf "'%s'," "${removed_names[@]}")
  db_sql "update cadangan_database set berkas_dihapus_pada = now() where berkas_dihapus_pada is null and nama_berkas in (${list%,})" > /dev/null
fi
# A dump that never finished is only ever a leftover.
find "$DATA_DIR/backup" -type f -name '*.part' -mtime +1 -delete
echo "Rotasi cadangan: $kept disimpan, $removed dihapus."
