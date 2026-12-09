-- Run once by setup.sh as the PostgreSQL superuser, with -v db=... -v owner_pw=... -v api_pw=... -v worker_pw=...
-- bakulanku_app holds the rights (no login); bakulanku_api is what the API logs in as; bakulanku_worker is what the worker
-- logs in as. The worker is in the group bakulanku_worker_fn, which the API is not in: functions that read data across stores
-- for the worker (reminders, WhatsApp keys) are granted to that group only, so a broken API cannot run them (W-07d stage 3x-0).
-- bakulanku_owner owns the tables and is used only by migrations and the admin commands.
\set ON_ERROR_STOP on
CREATE ROLE bakulanku_app NOLOGIN;
CREATE ROLE bakulanku_worker_fn NOLOGIN;
CREATE ROLE bakulanku_owner LOGIN PASSWORD :'owner_pw';
CREATE ROLE bakulanku_api LOGIN PASSWORD :'api_pw' IN ROLE bakulanku_app;
CREATE ROLE bakulanku_worker LOGIN PASSWORD :'worker_pw' IN ROLE bakulanku_app, bakulanku_worker_fn;
CREATE DATABASE :"db" OWNER bakulanku_owner;
-- Other applications share this PostgreSQL: their roles must not connect to this database.
REVOKE CONNECT, TEMPORARY ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO bakulanku_app;
