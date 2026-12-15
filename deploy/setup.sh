#!/usr/bin/env bash
# Run ONCE on the server: sudo /var/www/bakulanku/src/deploy/setup.sh bakulanku.bolinggo.org
# Creates the system user, folders, database, secrets, services and the nginx site. Starts nothing.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
need_root
DOMAIN=${1:-}
[[ $DOMAIN =~ ^[a-z0-9.-]+\.[a-z]+$ ]] || die "pakai: sudo $SRC_DIR/deploy/setup.sh nama.domain"

# --- Checks first: nothing is changed unless all of them pass ---------------------------------------
[ "$(realpath ..)" = "$SRC_DIR" ] || die "letakkan kode di $SRC_DIR (sekarang di $(realpath ..))"
for tool in rsync openssl nginx psql redis-cli curl npm git ss; do command -v $tool >/dev/null || die "$tool belum terpasang"; done
node_path=$(command -v node) || die "node belum terpasang"
[[ $node_path != /home/* && $node_path != /root/* ]] || die "node harus terpasang untuk seluruh sistem, bukan di $node_path"
[ "$(node -p 'process.versions.node.split(".")[0]')" = 22 ] || die "butuh Node 22"
mountpoint -q /srv/data || die "/srv/data tidak ter-mount; backup tidak boleh jatuh ke disk utama"
[ ! -e "$ETC_DIR/app.env" ] || die "$ETC_DIR/app.env sudah ada: setup sudah pernah dijalankan"
for port in $API_PORT $WEB_PORT; do
  ! ss -ltn | awk '{print $4}' | grep -q ":$port$" || die "port $port sudah dipakai"
done
pg_major=$(as_postgres psql -tAc 'show server_version_num' | cut -c1-2)
# 16 is where the project was built, 18 is what the first server runs: the whole test suite passes on both (15 Des 2026).
[ "$pg_major" = 16 ] || [ "$pg_major" = 18 ] \
  || die "PostgreSQL di port $DB_PORT versi '$pg_major'; yang diuji 16 dan 18. Klaster lain di server yang sama: sudo BK_DB_PORT=<port klaster> $SRC_DIR/deploy/setup.sh $DOMAIN (sudo menghapus variabel lingkungan kecuali ditulis seperti ini)"
for name in bakulanku_app bakulanku_worker_fn bakulanku_owner bakulanku_api bakulanku_worker; do
  [ -z "$(as_postgres psql -tAc "select 1 from pg_roles where rolname='$name'")" ] || die "role PostgreSQL $name sudah ada"
done
[ -z "$(as_postgres psql -tAc "select 1 from pg_database where datname='$DB_NAME'")" ] || die "database $DB_NAME sudah ada"
redis_db=${BK_REDIS_DB:-3}
redis-cli ping 2>/dev/null | grep -q PONG || die "Redis tidak menjawab tanpa password; sesuaikan skrip ini dan REDIS_URL"
nginx -t 2>/dev/null || die "konfigurasi nginx sekarang sudah bermasalah (nginx -t); bereskan dulu"
[ "$(redis-cli -n "$redis_db" dbsize | awk '{print $NF}')" = 0 ] \
  || die "database Redis nomor $redis_db tidak kosong; pilih nomor lain: sudo BK_REDIS_DB=4 $SRC_DIR/deploy/setup.sh $DOMAIN"
policy=$(redis-cli config get maxmemory-policy 2>/dev/null | tail -1 || true)
[ "$policy" = noeviction ] || echo "PERINGATAN: maxmemory-policy Redis '$policy'. Antrean pesan butuh 'noeviction'."

# --- Web server first: if nginx refuses the site, nothing else has been changed yet ------------------
listen=${BK_LISTEN:-127.0.0.1:80}
[[ $listen =~ ^([0-9.]+:)?[0-9]{1,5}$ ]] || die "BK_LISTEN: tulis 127.0.0.1:80 atau 80"
sed -e "s|@DOMAIN@|$DOMAIN|g" -e "s|@LISTEN@|$listen|g" nginx/bakulanku.conf > /etc/nginx/sites-available/bakulanku
ln -sf /etc/nginx/sites-available/bakulanku /etc/nginx/sites-enabled/bakulanku
nginx -t || { rm /etc/nginx/sites-enabled/bakulanku /etc/nginx/sites-available/bakulanku; die "nginx menolak situs ini"; }

# --- User and folders -------------------------------------------------------------------------------
for user in "$APP_USER" "$WORKER_USER" "$BUILD_USER"; do
  id "$user" >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$user"
done
install -d -m 755 "$RELEASES_DIR"
install -d -m 750 -o "$BUILD_USER" -g "$BUILD_USER" "$BUILD_HOME"
install -d -m 755 "$DATA_DIR"
install -d -m 750 -o "$APP_USER" -g "$APP_USER" "$DATA_DIR/foto"
install -d -m 700 "$DATA_DIR/backup" "$DATA_DIR/backup/db" "$DATA_DIR/backup/config" "$DATA_DIR/backup/foto"
install -d -m 700 "$ETC_DIR"
( umask 077; echo "BK_DB_PORT=$DB_PORT" > "$ETC_DIR/deploy.conf" )

# --- Database ---------------------------------------------------------------------------------------
secret() { openssl rand -hex 32; }
owner_pw=$(secret); api_pw=$(secret); worker_pw=$(secret)
# The pair that seals the WhatsApp keys of stores (W-07d 3c): the API gets the public half, only the worker the private half.
wa_seal_private=$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 2>/dev/null)
wa_seal_public=$(printf '%s\n' "$wa_seal_private" | openssl pkey -pubout)
# Through stdin so the passwords are not visible in the process list.
{ printf '\\set db %s\n\\set owner_pw %s\n\\set api_pw %s\n\\set worker_pw %s\n' "$DB_NAME" "$owner_pw" "$api_pw" "$worker_pw"; cat roles.sql; } \
  | as_postgres psql -q

# --- Secrets ----------------------------------------------------------------------------------------
umask 077
cat > "$ETC_DIR/app.env" <<ENV
NODE_ENV=production
DATABASE_URL=postgres://bakulanku_api:$api_pw@127.0.0.1:$DB_PORT/$DB_NAME
REDIS_URL=redis://127.0.0.1:6379/$redis_db
OTP_SECRET=$(secret)
ORDER_SECRET=$(secret)
TOTP_ENCRYPTION_KEY=$(secret)
API_PORT=$API_PORT
PHOTO_DIR=$DATA_DIR/foto
TRUSTED_PROXY_HOPS=1
PUBLIC_WEB_URL=https://$DOMAIN
WA_SEAL_KEY_VERSION=1
WA_SEAL_PUBLIC_KEY=$(printf '%s\n' "$wa_seal_public" | base64 -w0)
WA_PROVIDER=wazap
WA_WAZAP_URL=https://api-wazap.bolinggo.org/api/v1
# Isi dua baris ini dari dashboard WAZAP sebelum layanan dinyalakan.
WA_WAZAP_TOKEN=
WA_WAZAP_SESSION_ID=
# Nomor yang diberi tahu lewat WhatsApp kalau ada gangguan (62..., tanpa +). Boleh kosong.
ALERT_PHONE=
# Peta "Cari lapak" dan pemilih lokasi lapak. Daftar gratis di maptiler.com, buat kunci, batasi ke domain $DOMAIN. Kosong
# menampilkan pesan "peta tidak bisa dimuat" alih-alih peta rusak. update.sh membaca baris ini saat build web.
NEXT_PUBLIC_MAPTILER_KEY=
ENV
echo "DATABASE_MIGRATION_URL=postgres://bakulanku_owner:$owner_pw@127.0.0.1:$DB_PORT/$DB_NAME" > "$ETC_DIR/migrate.env"
# Read by systemd (as root) for the worker service only, after app.env. The API service never loads it.
{
  echo "WORKER_DATABASE_URL=postgres://bakulanku_worker:$worker_pw@127.0.0.1:$DB_PORT/$DB_NAME"
  echo "WA_SEAL_PRIVATE_KEYS=1:$(printf '%s\n' "$wa_seal_private" | base64 -w0)"
} > "$ETC_DIR/worker.env"
umask 022

# --- Services ------------------------------------------------------------------------
NODE_PATH_FOR_UNITS=$node_path
for unit_file in systemd/*.service systemd/*.timer; do install_unit "$unit_file"; done
systemctl daemon-reload
systemctl reload nginx

echo
echo "Selesai. Lanjutkan:"
echo "  1. sudo nano $ETC_DIR/app.env   (isi WA_WAZAP_TOKEN, WA_WAZAP_SESSION_ID, dan NEXT_PUBLIC_MAPTILER_KEY)"
echo "  2. sudo $SRC_DIR/deploy/update.sh"
