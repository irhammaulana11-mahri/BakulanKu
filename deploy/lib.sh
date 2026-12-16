# Shared by the deploy scripts. Paths and names can be overridden to rehearse away from the server.
#
# /var/www/bakulanku/src   the git checkout, owned by root: the scripts root runs live here
# /var/www/bakulanku/releases  one folder per release: built by BUILD_USER, then handed to root
# /var/www/bakulanku/app       link to the release that is running
# The application runs as APP_USER, which owns no code and cannot read the secret files.
# The base folder is where this checkout lives (…/src/deploy -> …), so every script and every unit agrees with where the
# code really is. BK_BASE_DIR overrides it only for a rehearsal.
_here=$(dirname "$(realpath "${BASH_SOURCE[0]}")")
BASE_DIR=${BK_BASE_DIR:-$(dirname "$(dirname "$_here")")}
[ -n "${BK_BASE_DIR:-}" ] || [ "$(basename "$(dirname "$_here")")" = src ] || BASE_DIR=/var/www/bakulanku
SRC_DIR=$BASE_DIR/src
RELEASES_DIR=$BASE_DIR/releases
APP_DIR=$BASE_DIR/app
BUILD_HOME=$BASE_DIR/build
ETC_DIR=${BK_ETC_DIR:-/etc/bakulanku}
DATA_DIR=${BK_DATA_DIR:-/srv/data/bakulanku}
DB_NAME=${BK_DB_NAME:-bakulanku}
APP_USER=bakulanku
# The worker runs as its own user, so the API (another user) cannot read its environment through /proc.
WORKER_USER=bakulanku-worker
BUILD_USER=bakulanku-build
# The PostgreSQL port is kept by setup.sh in deploy.conf (no secrets), so timers and later scripts find the same cluster
# when PostgreSQL 16 runs beside another version on a port other than 5432. Read as data, never sourced as shell.
# The file does not exist on a first install, and sed then exits 2: under `set -e -o pipefail` that would end the script without a word.
saved_port=$(sed -n 's/^BK_DB_PORT=//p' "$ETC_DIR/deploy.conf" 2>/dev/null | head -1 || true)
DB_PORT=${BK_DB_PORT:-${saved_port:-5432}}
[[ $DB_PORT =~ ^[0-9]{1,5}$ ]] && [ "$DB_PORT" -ge 1 ] && [ "$DB_PORT" -le 65535 ] || { echo "GAGAL: port PostgreSQL '$DB_PORT' tidak valid" >&2; exit 1; }
API_PORT=4000
WEB_PORT=3200
# How to become the PostgreSQL superuser.
# PGPORT also makes Debian's pg_wrapper pick the client of that cluster's version (a dump must be read by the same major version).
PG_AS=${BK_PG_AS-runuser -u postgres -- env -u PGCLUSTER PGPORT=$DB_PORT}

die() { echo "GAGAL: $*" >&2; exit 1; }
need_root() { [ "$(id -u)" = 0 ] || die "jalankan dengan sudo"; }
as_postgres() { $PG_AS "$@"; }
# One SQL statement on stdin to psql as the database owner, result as plain rows. Best effort by the callers: the table may not exist yet.
db_sql() { printf '%s\n' "$1" | as_postgres psql -qAt -F '|' -v ON_ERROR_STOP=1 "${@:2}" "$DB_NAME" 2>/dev/null || true; }
as_build() { runuser -u "$BUILD_USER" -- "$@"; }
# Reads KEY=value files into the environment, so secrets never appear in a command line.
load_env() { local file; set -a; for file in "$@"; do . "$file"; done; set +a; }
env_value() { sed -n "s/^$1=//p" "$2"; }

# Installs a systemd unit with the paths of this install filled in.
install_unit() { sed -e "s|@BASE_DIR@|$BASE_DIR|g" -e "s|@NODE@|${NODE_PATH_FOR_UNITS:-/usr/bin/node}|g" "$1" > "/etc/systemd/system/$(basename "$1")"; chmod 644 "/etc/systemd/system/$(basename "$1")"; }
