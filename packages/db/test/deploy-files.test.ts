/**
 * W-07d stage 3x-0: the deploy files must agree with each other about the worker role. They are never run in the tests, so
 * a drift (a role the setup does not make, a service that reads the wrong secret file) would only show on the server.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { readdirSync, readFileSync, statSync } from 'node:fs';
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

describe('the key pair that seals the WhatsApp keys of stores (W-07d 3c)', () => {
  const seal = read('deploy/add-wa-seal-keys.sh');

  it('setup puts the public half in app.env and the private half in worker.env only', () => {
    const appEnv = setup.slice(setup.indexOf('app.env" <<ENV'), setup.indexOf('\nENV\n') + 5);
    expect(appEnv).toMatch(/WA_SEAL_PUBLIC_KEY=/);
    expect(appEnv).not.toMatch(/PRIVATE/);
    expect(setup).toMatch(/WA_SEAL_PRIVATE_KEYS=1:[^\n]*\n[^\n]*> "\$ETC_DIR\/worker\.env"/);
    expect(setup).toMatch(/openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072/);
  });

  it('the upgrade script writes the private half to worker.env first and the public half to app.env, and refuses to run twice', () => {
    expect(seal.indexOf('WA_SEAL_PRIVATE_KEYS')).toBeGreaterThan(-1);
    expect(seal).toMatch(/WA_SEAL_PRIVATE_KEYS=[^\n]*>> "\$ETC_DIR\/worker\.env"/);
    expect(seal).toMatch(/WA_SEAL_PUBLIC_KEY=[^\n]*\n\} >> "\$ETC_DIR\/app\.env"/);
    expect(seal.indexOf('>> "$ETC_DIR/worker.env"')).toBeLessThan(seal.indexOf('>> "$ETC_DIR/app.env"'));
    expect(seal).toMatch(/grep -q '\^WA_SEAL_PRIVATE_KEYS='/);
  });

  it('the API service never reads worker.env, so it cannot get the private key', () => {
    expect(api).not.toContain('worker.env');
  });
});

describe('bootstrap.sh, the install on an empty server', () => {
  const boot = read('deploy/bootstrap.sh');
  const at = (needle: string) => boot.indexOf(needle);

  it('does its steps in order: packages, code, setup, WAZAP access, update, admin', () => {
    const order = ['apt-get install -y -qq postgresql-16', 'node_22.x', 'git clone', 'deploy/setup.sh', 'ask_secret WA_WAZAP_TOKEN', 'deploy/update.sh', 'buat-admin'];
    const positions = order.map(at);
    expect(positions.every((p) => p > -1)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('asks for secrets without echo and never puts one in a command line', () => {
    expect(boot).toMatch(/read -rsp "\$name: "/);
    expect(boot).not.toMatch(/WA_WAZAP_TOKEN=\S+\s+"?\$SRC_DIR/);
    expect(boot).toMatch(/\[\[ \$value =~ \$pattern \]\]/);
  });

  it('can be run again: it skips setup when app.env exists, and a finished clone', () => {
    expect(boot).toMatch(/if \[ -e "\$ETC_DIR\/app\.env" \]/);
    expect(boot).toMatch(/if \[ ! -d "\$SRC_DIR\/\.git" \]/);
  });

  it('sets Redis to noeviction and refuses a data folder that is not a drive of its own', () => {
    expect(boot).toMatch(/maxmemory-policy noeviction/);
    expect(boot).toMatch(/mountpoint -q \/srv\/data \|\| die/);
    expect(boot).not.toMatch(/BK_ALLOW_DATA_ON_ROOT_DISK/);
  });

  it('checks the fingerprint of every repository key it trusts', () => {
    expect(boot).toMatch(/add_key https:\/\/www\.postgresql\.org\S+ \S+ B97B0AFCAA1A47F044F244A07FCC7D46ACCC4CF8/);
    expect(boot).toMatch(/add_key https:\/\/deb\.nodesource\.com\S+ \S+ 6F71F525282841EEDAF851B42F59B5F99B1BE0B4/);
    expect(boot).not.toMatch(/curl [^\n]*\| gpg/);
  });

  it('never passes a secret as an argument and writes the new environment file closed from the start', () => {
    expect(boot).not.toMatch(/awk -v [^\n]*v="\$value"/);
    expect(boot).toMatch(/ENVIRON\["NEW_VALUE"\]/);
    expect(boot).toMatch(/umask 077/);
  });

  it('stops instead of deploying old code when the update fails, and uses the database port it was given', () => {
    expect(boot).toMatch(/merge --ff-only "origin\/\$BRANCH"/);
    expect(boot).not.toMatch(/pull --ff-only \|\| echo/);
    expect(boot).not.toMatch(/psql -t/);
    expect(boot).not.toMatch(/psql[^\n]*2>\/dev\/null/);
  });

  it('makes a deploy key, never prints its private half, and waits until GitHub accepts the public half', () => {
    expect(boot).toMatch(/ssh-keygen -t ed25519 -N ''/);
    expect(boot).toMatch(/while ! check=\$\(git ls-remote/);
    expect(boot).toMatch(/cat "\$DEPLOY_KEY\.pub"/);
    expect(boot).not.toMatch(/cat "\$DEPLOY_KEY"(?!\.)/);
  });

  it('uses an existing PostgreSQL 16 or 18 cluster, and keeps the port for every later script', () => {
    expect(boot).toMatch(/\$1==18 \|\| \$1==16/);
    expect(setup).toMatch(/\[ "\$pg_major" = 16 \] \|\| \[ "\$pg_major" = 18 \]/);
    expect(boot).toMatch(/pg_lsclusters --no-header/);
    expect(boot).toMatch(/export BK_DB_PORT=\$DB_PORT/);
    expect(setup).toMatch(/BK_DB_PORT=\$DB_PORT" > "\$ETC_DIR\/deploy\.conf"/);
    expect(read('deploy/lib.sh')).not.toMatch(/\. "\$ETC_DIR\/deploy\.conf"/);
    expect(read('deploy/lib.sh')).toMatch(/\^\[0-9\]\{1,5\}\$/);
    expect(setup).toMatch(/show server_version_num/);
    expect(read('deploy/lib.sh')).toMatch(/env -u PGCLUSTER PGPORT=\$DB_PORT/);
  });

  it('asks before changing what other applications share, and never restarts Redis', () => {
    expect(boot).toMatch(/Ubah ke noeviction\? \[y\/N\]/);
    expect(boot).toMatch(/Lanjut mengganti\? \[y\/N\]/);
    expect(boot).not.toMatch(/systemctl restart redis/);
    expect(boot).toMatch(/redis-cli config set maxmemory-policy noeviction/);
  });
});

describe('lib.sh on a first install', () => {
  // Found on the first real server (15 Des 2026): without /etc/bakulanku/deploy.conf, setup.sh ended with exit code 2 and no message.
  it('can be sourced under set -euo pipefail when the folder of the saved settings does not exist yet', () => {
    const run = spawnSync('bash', ['-c', 'set -euo pipefail; cd deploy; . ./lib.sh; echo "port=$DB_PORT"'], {
      cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, BK_ETC_DIR: '/nonexistent/bakulanku-etc', BK_BASE_DIR: '/nonexistent/base' },
    });
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout.trim()).toBe('port=5432');
  });

  it('still reads the saved port when the file exists', () => {
    const run = spawnSync('bash', ['-c', 'set -euo pipefail; d=$(mktemp -d); echo BK_DB_PORT=5433 > $d/deploy.conf; BK_ETC_DIR=$d; cd deploy; . ./lib.sh; echo "port=$DB_PORT"; rm -r $d'], {
      cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, BK_BASE_DIR: '/nonexistent/base' },
    });
    expect(run.status).toBe(0);
    expect(run.stdout.trim()).toBe('port=5433');
  });
});

describe('the nginx site behind the tunnel', () => {
  const site = read('deploy/nginx/bakulanku.conf');
  // Found on the first server (15 Des 2026): `listen 80` beside another site on 127.0.0.1:80 was never reached.
  it('listens where the tunnel connects, not on every address, and setup fills it in', () => {
    expect(site).toMatch(/^\s*listen @LISTEN@;$/m);
    expect(site).not.toMatch(/^\s*listen (\[::\]:)?80;/m);
    expect(setup).toMatch(/BK_LISTEN:-127\.0\.0\.1:80/);
    expect(setup).toMatch(/s\|@LISTEN@\|\$listen\|g/);
  });
});

describe('the deploy scripts', () => {
  // Found on the first server (15 Des 2026): backup-request.sh was not executable, so the timer failed every minute with 203/EXEC.
  it('are all executable, except lib.sh which is only sourced', () => {
    const scripts = readdirSync(path.join(root, 'deploy')).filter((name) => name.endsWith('.sh') && name !== 'lib.sh');
    expect(scripts.length).toBeGreaterThan(8);
    const plain = scripts.filter((name) => (statSync(path.join(root, 'deploy', name)).mode & 0o111) === 0);
    expect(plain).toEqual([]);
  });
});

describe('rotate-backups.sh', () => {
  const NOW = String(Date.UTC(2026, 11, 16, 5, 0, 0) / 1000); // 16 Dec 2026 05:00 UTC
  const dump = (stamp: string) => `db/bakulanku-${stamp}.dump`;
  const etc = (stamp: string) => `config/etc-${stamp}.tar.gz`;
  const run = (stamps: string[]) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'bk-rotate-'));
    for (const sub of ['db', 'config']) mkdirSync(path.join(dir, 'backup', sub), { recursive: true });
    for (const stamp of stamps) for (const file of [dump(stamp), etc(stamp)]) writeFileSync(path.join(dir, 'backup', file), 'x');
    const result = spawnSync('bash', [path.join(root, 'deploy/rotate-backups.sh')], {
      encoding: 'utf8', env: { PATH: process.env.PATH, TZ: 'UTC', BK_DATA_DIR: dir, BK_SKIP_MOUNT_CHECK: '1', BK_NOW: NOW, BK_ETC_DIR: path.join(dir, 'etc') },
    });
    return { dir, result, has: (stamp: string) => existsSync(path.join(dir, 'backup', dump(stamp))), hasEtc: (stamp: string) => existsSync(path.join(dir, 'backup', etc(stamp))) };
  };

  it('keeps every backup of the last 3 days, the newest of each day up to 14 days, the newest of each week after that', () => {
    const recent = ['20261216-013000', '20261215-183000', '20261215-113000', '20261214-013000'];
    const dayOld = ['20261211-183000', '20261211-113000', '20261211-013000'];
    const weekOld = ['20261107-013000', '20261106-013000'];
    const tooOld = ['20260906-013000'];
    const { result, has, hasEtc } = run([...recent, ...dayOld, ...weekOld, ...tooOld]);
    expect(result.status, result.stderr).toBe(0);
    for (const stamp of recent) expect(has(stamp), stamp).toBe(true);
    expect(has('20261211-183000')).toBe(true);
    expect(has('20261211-113000')).toBe(false);
    expect(has('20261211-013000')).toBe(false);
    expect(has('20261107-013000')).toBe(true);
    expect(has('20261106-013000')).toBe(false);
    expect(has('20260906-013000')).toBe(false);
    expect(hasEtc('20261211-113000')).toBe(false);
    expect(hasEtc('20261211-183000')).toBe(true);
  });

  it('never leaves fewer than the 2 newest backups, however old they are', () => {
    const { result, has } = run(['20260301-013000', '20260228-013000', '20260101-013000']);
    expect(result.status, result.stderr).toBe(0);
    expect(has('20260301-013000')).toBe(true);
    expect(has('20260228-013000')).toBe(true);
    expect(has('20260101-013000')).toBe(false);
  });

  it('leaves files that are not backups alone', () => {
    const { dir, result } = run(['20261216-013000']);
    writeFileSync(path.join(dir, 'backup/db/catatan.txt'), 'x');
    const again = spawnSync('bash', [path.join(root, 'deploy/rotate-backups.sh')], {
      encoding: 'utf8', env: { PATH: process.env.PATH, TZ: 'UTC', BK_DATA_DIR: dir, BK_SKIP_MOUNT_CHECK: '1', BK_NOW: NOW, BK_ETC_DIR: path.join(dir, 'etc') },
    });
    expect(result.status).toBe(0);
    expect(again.status, again.stderr).toBe(0);
    expect(existsSync(path.join(dir, 'backup/db/catatan.txt'))).toBe(true);
  });

  it('runs from backup.sh only after the dump was read back, and the timer fires three times a day', () => {
    const backup = read('deploy/backup.sh');
    expect(backup.indexOf('\n./rotate-backups.sh')).toBeGreaterThan(backup.indexOf('pg_restore --list'));
    expect(read('deploy/systemd/bakulanku-backup.timer').match(/^OnCalendar=/gm)).toHaveLength(3);
  });
});

describe('prune-backups.sh', () => {
  const run = (names: string[], files: string[]) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'bk-prune-'));
    for (const sub of ['db', 'config']) mkdirSync(path.join(dir, 'backup', sub), { recursive: true });
    for (const file of files) writeFileSync(path.join(dir, 'backup', file), 'x');
    const stub = path.join(dir, 'psql-stub.sh');
    writeFileSync(stub, `#!/bin/sh\ncat >/dev/null\nprintf '%s\\n' ${names.map((n) => `'${n}'`).join(' ')}\n`, { mode: 0o755 });
    const result = spawnSync('bash', [path.join(root, 'deploy/prune-backups.sh')], {
      encoding: 'utf8', env: { PATH: process.env.PATH, BK_DATA_DIR: dir, BK_SKIP_MOUNT_CHECK: '1', BK_PG_AS: stub, BK_ETC_DIR: path.join(dir, 'etc') },
    });
    return { dir, result };
  };
  const has = (dir: string, file: string) => existsSync(path.join(dir, 'backup', file));

  it('removes the older pre-migration backups and their configuration copy, and nothing else', () => {
    // The history lists the older ones (the newest is skipped by the query itself); a daily backup is not in the list.
    const { dir, result } = run(
      ['bakulanku-20261215-112848.dump', 'bakulanku-20261214-090000.dump'],
      ['db/bakulanku-20261215-112848.dump', 'config/etc-20261215-112848.tar.gz', 'db/bakulanku-20261214-090000.dump',
        'db/bakulanku-20261215-115709.dump', 'config/etc-20261215-115709.tar.gz', 'db/bakulanku-20261213-030000.dump'],
    );
    expect(result.status, result.stderr).toBe(0);
    expect(has(dir, 'db/bakulanku-20261215-112848.dump')).toBe(false);
    expect(has(dir, 'config/etc-20261215-112848.tar.gz')).toBe(false);
    expect(has(dir, 'db/bakulanku-20261214-090000.dump')).toBe(false);
    expect(has(dir, 'db/bakulanku-20261215-115709.dump')).toBe(true);
    expect(has(dir, 'config/etc-20261215-115709.tar.gz')).toBe(true);
    expect(has(dir, 'db/bakulanku-20261213-030000.dump')).toBe(true);
  });

  it('ignores a name that is not a backup file, so a bad row cannot make it delete something else', () => {
    const { dir, result } = run(['../../etc/passwd', 'bakulanku-x.dump', ''], ['db/bakulanku-20261215-115709.dump']);
    expect(result.status, result.stderr).toBe(0);
    expect(has(dir, 'db/bakulanku-20261215-115709.dump')).toBe(true);
    expect(result.stdout).toMatch(/: 0 berkas/);
  });

  it('is run by update.sh only after the release is healthy', () => {
    const update = read('deploy/update.sh');
    expect(update.indexOf('prune-backups.sh')).toBeGreaterThan(update.indexOf('deploy/check.sh'));
  });
});
