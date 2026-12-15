#!/usr/bin/env bash
# Commands that need the table owner:
#   sudo deploy/admin.sh buat-admin --phone 08xx --name "Nama" --email nama@contoh.id   (asks for the password; prints the authenticator key once)
#   sudo deploy/admin.sh ganti-kunci --phone 08xx                (admin lost the phone)
#   sudo deploy/admin.sh pasar "Pasar Dringu" "Probolinggo"      (merchants pick a market when signing up)
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
need_root
command=${1:-}; shift || true
# Only what the command needs, and as a user the running application cannot interfere with.
run() {
  load_env "$ETC_DIR/migrate.env"
  export TOTP_ENCRYPTION_KEY="$(env_value TOTP_ENCRYPTION_KEY "$ETC_DIR/app.env")"
  cd "$APP_DIR/apps/api" && as_build env HOME="$BUILD_HOME" node --import tsx src/admin-cli.ts "$@"
}
case $command in
  buat-admin) run "$@" ;;
  ganti-kunci) run --reset-totp "$@" ;;
  pasar)
    [ $# = 2 ] || die 'pakai: admin.sh pasar "Nama pasar" "Kota"'
    # psql quotes the values itself, and only does so for input read from stdin.
    echo "insert into pasar (nama, kota) values (:'nama', :'kota');" \
      | as_postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -v nama="$1" -v kota="$2" ;;
  *) die "perintah: buat-admin | ganti-kunci | pasar" ;;
esac
