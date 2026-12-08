#!/usr/bin/env bash
# Every 5 minutes (systemd timer). Reports to the journal, and by WhatsApp to ALERT_PHONE at most once an hour.
# It cannot report that the whole server is down: use an outside uptime monitor for that.
set -uo pipefail
cd "$(dirname "$0")"
. ./lib.sh
problems=()
for service in api web worker; do
  systemctl is-active --quiet "bakulanku-$service" || problems+=("layanan $service mati")
done
curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$API_PORT/health/ready" 2>/dev/null || problems+=("database atau Redis tidak menjawab")
curl -fsS -m 10 -o /dev/null "http://127.0.0.1:$WEB_PORT/" 2>/dev/null || problems+=("halaman web tidak menjawab")
[ -n "$(find "$DATA_DIR/backup/db" -name '*.dump' -mmin -1560 2>/dev/null)" ] || problems+=("tidak ada backup dalam 26 jam")
for disk in / /srv/data; do
  used=$(df --output=pcent "$disk" 2>/dev/null | tail -1 | tr -dc '0-9')
  [ "${used:-0}" -lt 90 ] || problems+=("disk $disk terisi ${used}%")
done

[ ${#problems[@]} -gt 0 ] || exit 0
text="BakulanKu gangguan: $(IFS=';'; echo "${problems[*]}")"
echo "$text" >&2

[ -z "${BK_NO_ALERT:-}" ] || exit 1
load_env "$ETC_DIR/app.env"
stamp=/run/bakulanku-alert
if [[ ${ALERT_PHONE:-} =~ ^[0-9]+$ ]] && [ -z "$(find "$stamp" -mmin -60 2>/dev/null)" ]; then
  body=$(printf '{"session_id":"%s","to":"%s","type":"text","message":"%s"}' "$WA_WAZAP_SESSION_ID" "$ALERT_PHONE" "$text")
  # Neither the key nor the number shows in the process list: one comes from a pipe, the other from stdin.
  printf '%s' "$body" | curl -fsS -m 15 -K <(printf 'header = "X-API-Key: %s"\n' "$WA_WAZAP_TOKEN") \
    -H 'Content-Type: application/json' --data-binary @- -o /dev/null "$WA_WAZAP_URL/messages/send" 2>/dev/null \
    && touch "$stamp"
fi
exit 1
