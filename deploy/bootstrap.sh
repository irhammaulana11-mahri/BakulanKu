#!/usr/bin/env bash
# Pemasangan BakulanKu dari server Ubuntu/Debian yang masih kosong, dalam satu perintah.
#
#   sudo ./bootstrap.sh bakulanku.contoh.id
#
# Aman di server yang sudah dipakai aplikasi lain: klaster PostgreSQL 18 atau 16 yang sudah menyala dipakai apa adanya; hanya bila tidak ada, 16 dipasang berdampingan,
# Redis dan Node yang sudah sesuai tidak diubah, Redis tidak di-restart.
#
# Urutannya: paket sistem (PostgreSQL 16, Redis, nginx, Node 22) -> kode dari GitHub -> setup.sh -> isi akses WAZAP
# -> update.sh (build, migrasi, nyalakan, periksa) -> admin dan pasar pertama. Aman dijalankan ulang: langkah yang
# sudah selesai dilewati, dan kalau berhenti di tengah jalan jalankan lagi perintah yang sama.
#
# Skrip ini boleh disalin sendiri ke server (scp), karena kodenya belum ada di sana saat pertama kali.
# Rahasia (token WAZAP, kunci) ditanyakan lewat prompt tanpa gema dan ditulis langsung ke /etc/bakulanku:
# tidak lewat argumen perintah, tidak masuk riwayat shell.
#
# Pilihan lewat variabel lingkungan (semuanya opsional):
#   BK_REPO               alamat git (default: git@github.com:irhammaulana11-mahri/BakulanKu.git)
#   BK_BRANCH             cabang yang dipasang (default: main)
#   BK_REDIS_DB           nomor database Redis (default 3)
set -euo pipefail

REPO=${BK_REPO:-git@github.com:irhammaulana11-mahri/BakulanKu.git}
BRANCH=${BK_BRANCH:-main}
BASE_DIR=${BK_BASE_DIR:-/var/www/bakulanku}
SRC_DIR=$BASE_DIR/src
ETC_DIR=${BK_ETC_DIR:-/etc/bakulanku}
DEPLOY_KEY=/root/.ssh/bakulanku_deploy
DB_PORT=${BK_DB_PORT:-5432}
DB_NAME=${BK_DB_NAME:-bakulanku}

say() { printf '\n==> %s\n' "$*"; }
die() { echo "GAGAL: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "jalankan dengan sudo"

DOMAIN=${1:-}
[[ $DOMAIN =~ ^[a-z0-9.-]+\.[a-z]+$ ]] || die "pakai: sudo $0 nama.domain   (mis. bakulanku.contoh.id)"
[ -t 0 ] || die "skrip ini bertanya (token WAZAP dan lain-lain): jalankan dari terminal, bukan dari pipa"

# --- Sistem yang didukung --------------------------------------------------------------------------
[ -r /etc/os-release ] || die "tidak ada /etc/os-release"
. /etc/os-release
case ${ID:-} in ubuntu|debian) ;; *) die "hanya Ubuntu atau Debian (ini: ${ID:-tidak dikenal})" ;; esac
command -v apt-get >/dev/null || die "apt-get tidak ada"
export DEBIAN_FRONTEND=noninteractive

# Kunci repositori: diunduh, lalu sidik jarinya harus sama dengan yang tertulis di sini, kalau tidak pemasangan berhenti.
add_key() { # url tujuan sidik-jari
  local url=$1 dest=$2 fingerprint=$3 tmp
  tmp=$(mktemp)
  curl -fsSL "$url" -o "$tmp" || { rm -f "$tmp"; die "gagal mengunduh kunci $url"; }
  gpg --show-keys --with-colons "$tmp" | awk -F: '$1=="fpr"{print $10}' | grep -qx "$fingerprint" \
    || { rm -f "$tmp"; die "sidik jari kunci dari $url tidak cocok ($fingerprint); pemasangan dihentikan"; }
  gpg --dearmor --yes -o "$dest" < "$tmp"
  rm -f "$tmp"
}

# --- 1. Paket sistem -------------------------------------------------------------------------------
say "Paket dasar"
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg git rsync openssl iproute2 nginx redis-server build-essential >/dev/null

install -d -m 755 /usr/share/keyrings

say "PostgreSQL"
# Klaster 18 atau 16 yang sudah menyala dipakai apa adanya (keduanya diuji penuh). Kalau tidak ada, paket 16 dipasang berdampingan: kalau versi lain sudah
# memakai 5432, Debian/Ubuntu memberi klaster 16 port berikutnya (biasanya 5433) dan klaster lama tidak disentuh.
cluster16_port() { pg_lsclusters --no-header 2>/dev/null | awk '($1==18 || $1==16) && $4=="online"{print $3; exit}'; }
DB_PORT=$(cluster16_port || true)
if [ -z "$DB_PORT" ]; then
  if ! apt-cache policy postgresql-16 | grep -q 'Candidate: [0-9]'; then
    # Sumber resmi PostgreSQL untuk rilis yang belum membawa versi 16.
    add_key https://www.postgresql.org/media/keys/ACCC4CF8.asc /usr/share/keyrings/postgresql.gpg B97B0AFCAA1A47F044F244A07FCC7D46ACCC4CF8
    echo "deb [signed-by=/usr/share/keyrings/postgresql.gpg] https://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" \
      > /etc/apt/sources.list.d/pgdg.list
    apt-get update -qq
  fi
  apt-get install -y -qq postgresql-16 postgresql-client-16 >/dev/null
  systemctl enable --now postgresql >/dev/null 2>&1 || true
  DB_PORT=$(cluster16_port || true)
fi
[ -n "$DB_PORT" ] || die "tidak ada klaster PostgreSQL 16 atau 18 yang menyala (lihat: pg_lsclusters)"
export BK_DB_PORT=$DB_PORT
pg_major=$(runuser -u postgres -- psql -p "$DB_PORT" -tAc 'show server_version_num' | cut -c1-2)
[ "$pg_major" = 16 ] || [ "$pg_major" = 18 ] || die "port $DB_PORT bukan PostgreSQL 16 atau 18"
echo "PostgreSQL $pg_major di port $DB_PORT"

say "Node 22"
current_node=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$current_node" != 22 ]; then
  if [ "$current_node" != 0 ]; then
    echo "Node versi $current_node sudah terpasang untuk seluruh sistem; memasang Node 22 menggantinya untuk SEMUA aplikasi di server ini."
    read -rp "Lanjut mengganti? [y/N] " yes
    [[ $yes =~ ^[yY]$ ]] || die "dibatalkan: pasang Node 22 sendiri tanpa menggantikan yang ada, lalu jalankan ulang"
  fi
  add_key https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key /usr/share/keyrings/nodesource.gpg 6F71F525282841EEDAF851B42F59B5F99B1BE0B4
  echo "deb [signed-by=/usr/share/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update -qq
  apt-get install -y -qq nodejs >/dev/null
fi
node_path=$(command -v node)
[[ $node_path != /home/* && $node_path != /root/* ]] || die "node harus terpasang untuk seluruh sistem, bukan di $node_path"
[ "$(node -p 'process.versions.node.split(".")[0]')" = 22 ] || die "Node 22 tidak terpasang"

say "Redis"
# Antrean pesan WhatsApp tidak boleh kehilangan job karena memori penuh. Kalau Redis sudah noeviction, tidak ada yang diubah
# dan Redis tidak di-restart (server ini bisa dipakai aplikasi lain). Kalau belum, kebijakan diubah lewat perintah, tanpa restart.
systemctl enable --now redis-server >/dev/null 2>&1 || systemctl enable --now redis >/dev/null 2>&1 || true
redis-cli ping | grep -q PONG || die "Redis tidak menjawab (kata sandi? skrip ini mengasumsikan Redis lokal tanpa kata sandi)"
if [ "$(redis-cli config get maxmemory-policy | tail -1)" != noeviction ]; then
  echo "Redis di server ini memakai kebijakan memori '$(redis-cli config get maxmemory-policy | tail -1)'. Antrean BakulanKu butuh 'noeviction',"
  echo "yang berlaku untuk SEMUA pengguna Redis ini; aplikasi lain yang mengandalkan penghapusan otomatis bisa mulai menerima galat memori penuh."
  read -rp "Ubah ke noeviction? [y/N] " yes
  [[ $yes =~ ^[yY]$ ]] || die "dibatalkan: pakai Redis tersendiri (port lain) lalu ubah REDIS_URL, atau setujui perubahan ini"
  redis-cli config set maxmemory-policy noeviction >/dev/null
  if [ -f /etc/redis/redis.conf ]; then
    sed -i '/^maxmemory-policy/d' /etc/redis/redis.conf
    echo 'maxmemory-policy noeviction' >> /etc/redis/redis.conf
  else
    echo "PERINGATAN: /etc/redis/redis.conf tidak ada; kebijakan hanya berlaku sampai Redis dimulai ulang. Tulis maxmemory-policy noeviction di konfigurasi Redis Anda."
  fi
fi
systemctl enable --now nginx >/dev/null 2>&1; systemctl is-active --quiet nginx || die "nginx tidak menyala (port 80 dipakai layanan lain? lihat: journalctl -u nginx -n 20)"

# --- 2. Folder data --------------------------------------------------------------------------------
say "Folder data /srv/data"
# Backup (backup.sh dan timernya) menolak /srv/data yang bukan drive tersendiri: backup di disk yang sama tidak menyelamatkan apa pun.
mountpoint -q /srv/data || die "/srv/data bukan drive tersendiri. Pasang drive kedua di sana (fstab), lalu jalankan ulang perintah ini."

# --- 3. Kode ---------------------------------------------------------------------------------------
say "Kode dari GitHub"
if [ ! -d "$SRC_DIR/.git" ]; then
  install -d -m 755 "$BASE_DIR"
  if [[ $REPO == git@* || $REPO == ssh://* ]]; then
    if [ ! -f "$DEPLOY_KEY" ]; then
      install -d -m 700 /root/.ssh
      ssh-keygen -t ed25519 -N '' -C "bakulanku-deploy@$(hostname)" -f "$DEPLOY_KEY" >/dev/null
      echo
      echo "Kunci deploy dibuat. Kunci pribadinya tinggal di $DEPLOY_KEY (izin 600, hanya root) dan tidak ditampilkan."
    fi
    export GIT_SSH_COMMAND="ssh -i $DEPLOY_KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o BatchMode=yes -o ConnectTimeout=10"
    [ -f "$DEPLOY_KEY.pub" ] || ssh-keygen -y -f "$DEPLOY_KEY" > "$DEPLOY_KEY.pub"
    while ! check=$(git ls-remote "$REPO" HEAD 2>&1); do
      echo "GitHub belum menerima kunci ini: $(printf '%s' "$check" | tail -1)"
      echo "Pasang kunci publik berikut di GitHub (repo > Settings > Deploy keys, tanpa izin tulis):"
      cat "$DEPLOY_KEY.pub"
      read -rp "Tekan Enter setelah dipasang (Ctrl+C untuk berhenti): " _
    done
  fi
  git clone --branch "$BRANCH" "$REPO" "$SRC_DIR" || die "git clone gagal. Kalau memakai kunci deploy: sudah dipasang di GitHub?"
  # Kunci hanya dipakai saat pull berikutnya oleh root; simpan di konfigurasi git repo ini saja.
  [ -z "${GIT_SSH_COMMAND:-}" ] || git -C "$SRC_DIR" config core.sshCommand "$GIT_SSH_COMMAND"
else
  git -C "$SRC_DIR" fetch origin "$BRANCH" && git -C "$SRC_DIR" checkout -q "$BRANCH" && git -C "$SRC_DIR" merge --ff-only "origin/$BRANCH" \
    || die "kode di $SRC_DIR tidak bisa dimutakhirkan ke $BRANCH (jaringan, kunci deploy, atau riwayat berbeda)"
fi
chown -R root:root "$SRC_DIR"

# --- 4. setup.sh -----------------------------------------------------------------------------------
if [ -e "$ETC_DIR/app.env" ]; then
  say "setup.sh sudah pernah dijalankan: dilewati"
else
  say "setup.sh (pengguna, database, rahasia, layanan, nginx)"
  BK_REDIS_DB=${BK_REDIS_DB:-3} "$SRC_DIR/deploy/setup.sh" "$DOMAIN"
fi

# --- 5. Akses WAZAP --------------------------------------------------------------------------------
# Ditulis langsung ke app.env. Nilainya dibatasi pada karakter yang aman, supaya tidak bisa menyisipkan baris lain.
set_env() { # nama nilai
  local name=$1 value=$2
  grep -q "^$name=" "$ETC_DIR/app.env" || die "$name tidak ada di $ETC_DIR/app.env"
  # Berkas baru dibuat tertutup sejak awal. Nilai lewat lingkungan, bukan argumen: tidak terbaca di daftar proses
  # dan garis miring terbalik tidak diartikan.
  ( umask 077
    NEW_VALUE=$value awk -v n="$name" 'BEGIN{FS=OFS="="} $1==n {print n "=" ENVIRON["NEW_VALUE"]; next} {print}' "$ETC_DIR/app.env" > "$ETC_DIR/app.env.new" )
  chmod --reference="$ETC_DIR/app.env" "$ETC_DIR/app.env.new"
  chown --reference="$ETC_DIR/app.env" "$ETC_DIR/app.env.new"
  mv "$ETC_DIR/app.env.new" "$ETC_DIR/app.env"
}
ask_secret() { # nama prompt pola
  local name=$1 prompt=$2 pattern=$3 value
  if [ -n "$(sed -n "s/^$name=//p" "$ETC_DIR/app.env")" ]; then return 0; fi
  echo
  echo "Dari dashboard WAZAP (wazap.bolinggo.org): $prompt"
  read -rsp "$name: " value; echo
  [[ $value =~ $pattern ]] || die "$name kosong atau berisi karakter yang tidak dikenal"
  set_env "$name" "$value"
}
say "Akses WAZAP"
ask_secret WA_WAZAP_TOKEN "API key dengan scope messages:send" '^[A-Za-z0-9._~+/=-]{8,256}$'
ask_secret WA_WAZAP_SESSION_ID "ID sesi WhatsApp yang berstatus CONNECTED (nomor pengirim platform)" '^[A-Za-z0-9_-]{1,64}$'
if [ -z "$(sed -n 's/^ALERT_PHONE=//p' "$ETC_DIR/app.env")" ]; then
  read -rp "Nomor yang dikabari lewat WhatsApp kalau ada gangguan (62..., tanpa +, boleh kosong): " alert
  if [ -n "$alert" ]; then [[ $alert =~ ^62[0-9]{8,13}$ ]] || die "format nomor: 62 lalu angka, tanpa + atau spasi"; set_env ALERT_PHONE "$alert"; fi
fi

# --- 6. Build, migrasi, nyalakan -------------------------------------------------------------------
say "update.sh (build, backup, migrasi, nyalakan, periksa)"
"$SRC_DIR/deploy/update.sh"

# --- 7. Admin dan pasar pertama --------------------------------------------------------------------
say "Admin dan pasar pertama"
admins=$(runuser -u postgres -- psql -p "$DB_PORT" -d "$DB_NAME" -tAc "select count(*) from pengguna where admin_platform")
if [ "${admins:-0}" = 0 ]; then
  read -rp "Buat admin platform sekarang? [y/N] " yes
  if [[ $yes =~ ^[yY]$ ]]; then
    read -rp "Nomor HP admin (08...): " phone
    read -rp "Nama admin: " name
    read -rp "Email admin (untuk masuk): " email
    [[ $phone =~ ^(\+62|62|0)8[0-9]{8,12}$ ]] || die "nomor HP tidak dikenal"
    [ -n "$name" ] || die "nama admin tidak boleh kosong"
    [[ $email =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || die "email admin tidak valid"
    echo "Kata sandi ditanyakan di terminal. Kunci authenticator ditampilkan SEKALI. Catat sekarang."
    "$SRC_DIR/deploy/admin.sh" buat-admin --phone "$phone" --name "$name" --email "$email"
  fi
else
  echo "Admin sudah ada: dilewati."
fi
markets=$(runuser -u postgres -- psql -p "$DB_PORT" -d "$DB_NAME" -tAc "select count(*) from pasar")
if [ "${markets:-0}" = 0 ]; then
  read -rp "Nama pasar pertama (kosong = lewati; tanpa pasar pedagang tidak bisa mendaftar): " market
  if [ -n "$market" ]; then
    read -rp "Kota: " city
    [ -n "$city" ] || die "kota tidak boleh kosong"
    "$SRC_DIR/deploy/admin.sh" pasar "$market" "$city"
  fi
fi

cat <<DONE

Selesai. Yang masih harus dikerjakan sendiri (lihat $SRC_DIR/deploy/README.md):
  1. Cloudflare Tunnel: public hostname $DOMAIN -> http://localhost:80, dan "Always Use HTTPS" aktif.
  2. Buka https://$DOMAIN dari HP dengan data seluler, lalu: sudo tail -3 /var/log/nginx/bakulanku.access.log
     Alamat di awal baris harus alamat HP itu, bukan 127.0.0.1 atau 10.x.
  3. Masuk sebagai admin (OTP tiba di WhatsApp), lalu masukkan kode authenticator.
  4. sudo $SRC_DIR/deploy/restore-test.sh   (backup yang belum pernah dipulihkan belum bisa dipercaya)
  5. Pasang pemantau dari luar ke https://$DOMAIN/api/health/ready
  6. Salin backup di /srv/data/bakulanku/backup ke tempat lain secara berkala.
DONE
