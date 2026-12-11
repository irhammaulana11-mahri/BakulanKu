#!/usr/bin/env bash
# Runs a local PostgreSQL 16 cluster for machines without Docker.
# Usage: scripts/dev-postgres.sh start|stop
# The port is the one in .env (DATABASE_MIGRATION_URL, else DATABASE_URL), so the app and this cluster always agree.
# PGPORT_DEV overrides it; without both, 5433.
set -euo pipefail
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
# The data directory needs a filesystem with POSIX permissions (not NTFS/FUSE).
DATA="${PGDATA_DIR:-$HOME/.local/share/bakulanku/pgdata}"

# Reads the port out of .env without running it: only the port of the first matching URL line is taken.
port_from_env() {
  local file key line
  file="$(dirname "${BASH_SOURCE[0]}")/../.env"
  [ -f "$file" ] || return 0
  for key in DATABASE_MIGRATION_URL DATABASE_URL; do
    line="$(grep -m1 "^${key}=" "$file" || true)"
    [ -n "$line" ] || continue
    sed -nE 's#^[^=]+=[a-z]+://[^/@]*@?[^/:@]*:([0-9]+)(/.*)?$#\1#p' <<<"$line" | head -n1
    return 0
  done
}
PORT="${PGPORT_DEV:-$(port_from_env)}"
PORT="${PORT:-5433}"

case "${1:-start}" in
  start)
    if [ ! -f "$DATA/PG_VERSION" ]; then
      mkdir -p "$DATA"
      "$BIN/initdb" -D "$DATA" -U postgres --auth=trust -E UTF8 >/dev/null
    fi
    "$BIN/pg_ctl" -D "$DATA" -o "-p $PORT -c listen_addresses=localhost -c unix_socket_directories=''" -l "$DATA/server.log" -w start
    psql="psql -h localhost -p $PORT -U postgres -v ON_ERROR_STOP=1 -qAt"
    [ "$($psql -c "select 1 from pg_database where datname='bakulanku'")" = 1 ] || $psql -c 'create database bakulanku'
    [ "$($psql -c "select 1 from pg_roles where rolname='bakulanku_app'")" = 1 ] || $psql -c 'create role bakulanku_app nologin'
    [ "$($psql -c "select 1 from pg_roles where rolname='bakulanku_api'")" = 1 ] || \
      $psql -c "create role bakulanku_api login password 'app_dev_password' in role bakulanku_app"
    # The worker's own login and the group only it is in (W-07d stage 3x-0).
    [ "$($psql -c "select 1 from pg_roles where rolname='bakulanku_worker_fn'")" = 1 ] || $psql -c 'create role bakulanku_worker_fn nologin'
    [ "$($psql -c "select 1 from pg_roles where rolname='bakulanku_worker'")" = 1 ] || \
      $psql -c "create role bakulanku_worker login password 'worker_dev_password' in role bakulanku_app, bakulanku_worker_fn"
    echo "PostgreSQL ready on localhost:$PORT"
    ;;
  stop) "$BIN/pg_ctl" -D "$DATA" stop ;;
  *) echo "usage: $0 start|stop" >&2; exit 1 ;;
esac
