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
dir=$DATA_DIR/backup/db

declare -A seen_day seen_week
kept=0
removed=0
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
  fi
done < <(find "$dir" -maxdepth 1 -type f -name "$DB_NAME-*.dump" 2>/dev/null | sort -r)
# A dump that never finished is only ever a leftover.
find "$DATA_DIR/backup" -type f -name '*.part' -mtime +1 -delete
echo "Rotasi cadangan: $kept disimpan, $removed dihapus."
