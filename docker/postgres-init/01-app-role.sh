#!/bin/sh
# Creates the restricted role the application logs in with. Migrations grant
# privileges to the group role `bakulanku_app`.
set -eu
psql -v ON_ERROR_STOP=1 -v pwd="$APP_DB_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE bakulanku_app NOLOGIN;
CREATE ROLE bakulanku_api LOGIN PASSWORD :'pwd' IN ROLE bakulanku_app;
SQL
