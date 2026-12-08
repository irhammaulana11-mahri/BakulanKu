# Shared by the deploy scripts. Paths and names can be overridden to rehearse away from the server.
# SRC_DIR is the git checkout, owned by root: the scripts root runs live there. APP_DIR is a copy the application
# user owns, where it installs and builds; nothing in it is ever run as root.
SRC_DIR=${BK_SRC_DIR:-/opt/bakulanku/src}
APP_DIR=${BK_APP_DIR:-/opt/bakulanku/app}
ETC_DIR=${BK_ETC_DIR:-/etc/bakulanku}
DATA_DIR=${BK_DATA_DIR:-/srv/data/bakulanku}
DB_NAME=${BK_DB_NAME:-bakulanku}
APP_USER=bakulanku
API_PORT=4000
WEB_PORT=3200
# How to become the PostgreSQL superuser.
PG_AS=${BK_PG_AS-runuser -u postgres --}

die() { echo "GAGAL: $*" >&2; exit 1; }
need_root() { [ "$(id -u)" = 0 ] || die "jalankan dengan sudo"; }
as_postgres() { $PG_AS "$@"; }
as_app() { runuser -u "$APP_USER" -- "$@"; }
# Run as the application user, so root never writes inside a folder that user controls.
sync_code() {
  as_app rsync -a --delete --exclude=.git --exclude=node_modules --exclude=.next --exclude=dist --exclude=.turbo \
    --exclude=.cache --exclude=.local --exclude=.config --exclude=.npm "$SRC_DIR/" "$APP_DIR/"
}
# Reads KEY=value files into the environment, so secrets never appear in a command line.
load_env() { local file; set -a; for file in "$@"; do . "$file"; done; set +a; }
