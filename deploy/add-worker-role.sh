#!/usr/bin/env bash
# ONE TIME, on a server that was set up before W-07d stage 3x-0: adds the worker's own database role, OS user and
# /etc/bakulanku/worker.env, and the worker service unit. Run before the first update.sh that carries a migration for the worker.
# Usage: sudo /var/www/bakulanku/src/deploy/add-worker-role.sh
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
need_root
[ -e "$ETC_DIR/app.env" ] || die "setup.sh belum pernah dijalankan"
[ ! -e "$ETC_DIR/worker.env" ] || die "$ETC_DIR/worker.env sudah ada: sudah pernah dijalankan"
id "$WORKER_USER" >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$WORKER_USER"
worker_pw=$(openssl rand -hex 32)
# Through stdin so the password is not visible in the process list. One transaction: a failure leaves nothing behind.
printf '\\set db %s\n\\set worker_pw %s\n' "$DB_NAME" "$worker_pw" | cat - <(cat <<'SQL'
BEGIN;
CREATE ROLE bakulanku_worker_fn NOLOGIN;
CREATE ROLE bakulanku_worker LOGIN PASSWORD :'worker_pw' IN ROLE bakulanku_app, bakulanku_worker_fn;
COMMIT;
SQL
) | as_postgres psql -q -v ON_ERROR_STOP=1 -d "$DB_NAME"
umask 077
echo "WORKER_DATABASE_URL=postgres://bakulanku_worker:$worker_pw@127.0.0.1:$DB_PORT/$DB_NAME" > "$ETC_DIR/worker.env"
node_path=$(command -v node) || die "node belum terpasang"
sed "s|@NODE@|$node_path|g" systemd/bakulanku-worker.service > /etc/systemd/system/bakulanku-worker.service
systemctl daemon-reload
echo "Selesai. Jalankan update.sh untuk memulai ulang worker dengan login barunya."
