#!/bin/sh
# Creates the restricted role the application logs in with. Migrations grant
# privileges to the group role `bakulanku_app`.
set -eu
psql -v ON_ERROR_STOP=1 -v pwd="$APP_DB_PASSWORD" -v worker_pwd="${WORKER_DB_PASSWORD:-worker_dev_password}" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE bakulanku_app NOLOGIN;
CREATE ROLE bakulanku_worker_fn NOLOGIN;
CREATE ROLE bakulanku_api LOGIN PASSWORD :'pwd' IN ROLE bakulanku_app;
-- The worker's own login (W-07d stage 3x-0): it may run the functions made for the worker, the API login may not.
CREATE ROLE bakulanku_worker LOGIN PASSWORD :'worker_pwd' IN ROLE bakulanku_app, bakulanku_worker_fn;
SQL
