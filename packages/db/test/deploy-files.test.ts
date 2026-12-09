/**
 * W-07d stage 3x-0: the deploy files must agree with each other about the worker role. They are never run in the tests, so
 * a drift (a role the setup does not make, a service that reads the wrong secret file) would only show on the server.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const roles = read('deploy/roles.sql');
const setup = read('deploy/setup.sh');
const worker = read('deploy/systemd/bakulanku-worker.service');
const api = read('deploy/systemd/bakulanku-api.service');
const lib = read('deploy/lib.sh');
const upgrade = read('deploy/add-worker-role.sh');

describe('the worker role in the deploy files', () => {
  it('roles.sql makes a login role for the worker that is in the app group and the worker group, and a group only the worker is in', () => {
    expect(roles).toMatch(/CREATE ROLE bakulanku_worker_fn NOLOGIN;/);
    expect(roles).toMatch(/CREATE ROLE bakulanku_worker LOGIN PASSWORD :'worker_pw' IN ROLE bakulanku_app, bakulanku_worker_fn;/);
    // The API login is not in the worker group.
    expect(roles).toMatch(/CREATE ROLE bakulanku_api LOGIN PASSWORD :'api_pw' IN ROLE bakulanku_app;/);
  });

  it('setup.sh checks, creates and hands over the new role and user, and keeps the password out of the process list', () => {
    expect(setup).toContain('bakulanku_worker_fn');
    expect(setup).toMatch(/for name in [^;\n]*bakulanku_worker[^;\n]*; do/);
    expect(setup).toMatch(/worker_pw=\$\(secret\)/);
    expect(setup).toMatch(/\\set worker_pw %s/);
    expect(setup).toMatch(/\$ETC_DIR\/worker\.env/);
    expect(setup).toMatch(/WORKER_DATABASE_URL=postgres:\/\/bakulanku_worker:\$worker_pw@/);
    expect(setup).toContain('"$WORKER_USER"');
  });

  it('the worker is its own operating-system user, so the API (another user) cannot read its environment', () => {
    expect(lib).toMatch(/^WORKER_USER=bakulanku-worker$/m);
    expect(worker).toMatch(/^User=bakulanku-worker$/m);
    expect(api).toMatch(/^User=bakulanku$/m);
  });

  it('only the worker service reads worker.env, after app.env', () => {
    expect(worker).toMatch(/EnvironmentFile=\/etc\/bakulanku\/app\.env\nEnvironmentFile=\/etc\/bakulanku\/worker\.env/);
    expect(api).not.toContain('worker.env');
    for (const file of ['deploy/systemd/bakulanku-web.service']) expect(read(file)).not.toContain('worker.env');
  });

  it('the file is private to root, and the setup makes it before anything else can read it', () => {
    expect(setup).toMatch(/umask 077[\s\S]*worker\.env/);
  });

  it('the one-time upgrade for installed servers makes the same roles, in one transaction, and the same file', () => {
    expect(upgrade).toMatch(/BEGIN;[\s\S]*CREATE ROLE bakulanku_worker_fn NOLOGIN;[\s\S]*IN ROLE bakulanku_app, bakulanku_worker_fn;[\s\S]*COMMIT;/);
    expect(upgrade).toMatch(/WORKER_DATABASE_URL=postgres:\/\/bakulanku_worker:\$worker_pw@/);
    expect(upgrade).toMatch(/umask 077/);
    expect(upgrade).toMatch(/\$ETC_DIR\/worker\.env/);
  });
});
