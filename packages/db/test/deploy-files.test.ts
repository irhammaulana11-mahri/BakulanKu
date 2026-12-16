/**
 * W-07d stage 3x-0: the deploy files must agree with each other about the worker role. They are never run in the tests, so
 * a drift (a role the setup does not make, a service that reads the wrong secret file) would only show on the server.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
  // The mode git records is what the server gets. The mode of the file here proves nothing where core.fileMode is off:
  // verify-backup.sh and backup-scheduled.sh shipped as 100644 that way (17 Des 2026), so no check and no scheduled backup ran.
  it('are all committed as executable, except lib.sh which is only sourced', () => {
    const listed = spawnSync('git', ['ls-files', '-s', '--', 'deploy/*.sh'], { cwd: root, encoding: 'utf8' });
    const scripts = listed.stdout.trim().split('\n').filter((line) => !line.endsWith('deploy/lib.sh'));
    expect(scripts.length).toBeGreaterThan(8);
    expect(scripts.filter((line) => !line.startsWith('100755 '))).toEqual([]);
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

  it('runs from backup.sh only after the dump was read back', () => {
    const backup = read('deploy/backup.sh');
    expect(backup.indexOf('\n./rotate-backups.sh')).toBeGreaterThan(backup.indexOf('pg_restore --list'));
  });

  describe('with the retention chosen in the menu', () => {
    // A stand-in for "runuser -u postgres psql": answers the settings query, and logs every statement with its variables.
    const stub = (dir: string, settings: string) => {
      const file = path.join(dir, 'psql-stub.sh');
      writeFileSync(file, `#!/bin/sh\nsql=$(cat)\necho "$sql $*" >> "${dir}/sql.log"\ncase "$sql" in\n*simpan_semua_hari*) echo '${settings}';;\nesac\n`, { mode: 0o755 });
      return file;
    };
    const run = (stamps: string[], settings: string) => {
      const dir = mkdtempSync(path.join(tmpdir(), 'bk-rotate-set-'));
      for (const sub of ['db', 'config']) mkdirSync(path.join(dir, 'backup', sub), { recursive: true });
      for (const stamp of stamps) writeFileSync(path.join(dir, 'backup', dump(stamp)), 'x');
      const result = spawnSync('bash', [path.join(root, 'deploy/rotate-backups.sh')], {
        encoding: 'utf8', env: { PATH: process.env.PATH, TZ: 'UTC', BK_DATA_DIR: dir, BK_SKIP_MOUNT_CHECK: '1', BK_NOW: NOW, BK_ETC_DIR: path.join(dir, 'etc'), BK_PG_AS: stub(dir, settings) },
      });
      const log = existsSync(path.join(dir, 'sql.log')) ? readFileSync(path.join(dir, 'sql.log'), 'utf8') : '';
      return { dir, result, log, has: (stamp: string) => existsSync(path.join(dir, 'backup', dump(stamp))) };
    };
    const week = ['20261216-013000', '20261215-183000', '20261214-013000', '20261213-013000', '20261212-013000'];

    it('keeps every backup for as many days as the menu says, and as many newest ones as it says', () => {
      const { result, has } = run(week, '5|20|80|4');
      expect(result.status, result.stderr).toBe(0);
      for (const stamp of week) expect(has(stamp), stamp).toBe(true); // all within 5 days
      const narrow = run([...week, '20261210-013000', '20261210-113000'], '2|10|40|2');
      expect(narrow.has('20261216-013000')).toBe(true);
      expect(narrow.has('20261215-183000')).toBe(true);
      expect(narrow.has('20261214-013000')).toBe(true); // newest of its day, inside the daily window
      expect(narrow.has('20261210-113000')).toBe(true);
      expect(narrow.has('20261210-013000')).toBe(false); // second of a day outside "all"
    });

    it('marks the history row of each backup it removes, by name', () => {
      const { result, log } = run(['20261216-013000', '20261216-003000', '20260101-013000', '20260101-003000'], '3|17|73|2');
      expect(result.status, result.stderr).toBe(0);
      expect(log).toMatch(/update cadangan_database set berkas_dihapus_pada = now\(\)[^\n]*nama_berkas in \('bakulanku-20260101-013000\.dump','bakulanku-20260101-003000\.dump'\)/);
    });

    it('keeps the defaults for a row outside the limits, or that is not numbers, and never uses it as shell', () => {
      for (const bad of ['1|1|1|1', '0|17|73|2', '3|17|73|1', '3|17|9999|2', '3;rm -rf /|17|73|2', '3|17|73', 'x']) {
        const { result, has } = run(['20261216-013000', '20261215-183000', '20261214-013000', '20261211-183000', '20261211-113000'], bad);
        expect(result.status, `${bad}: ${result.stderr}`).toBe(0);
        expect(has('20261211-183000'), bad).toBe(true);
        expect(has('20261211-113000'), bad).toBe(false);
      }
    });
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

describe('backup-scheduled.sh, the hours chosen in the menu', () => {
  // 16 Dec 2026 12:00 WIB = 05:00 UTC. The hours 01:30, 11:30 and 18:30 WIB give the slots below.
  const at = (hour: number, minute: number, day = 16) => Date.UTC(2026, 11, day, hour - 7, minute, 0) / 1000;
  const NOW = at(12, 0);
  const SETTINGS = 'true|01:30,11:30,18:30';

  const run = (options: { settings?: string; state?: number | null; open?: number; now?: number } = {}) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'bk-sched-'));
    mkdirSync(path.join(dir, 'backup'), { recursive: true });
    if (options.state !== null && options.state !== undefined) writeFileSync(path.join(dir, 'backup/.last-scheduled-slot'), `${options.state}\n`);
    const stub = path.join(dir, 'psql-stub.sh');
    writeFileSync(stub, `#!/bin/sh
sql=$(cat)
echo "$sql $*" >> "${dir}/sql.log"
case "$sql" in
*pg_database_size*) echo 4242;;
*"from pengaturan_cadangan where id = 1"*) echo '${options.settings ?? SETTINGS}';;
*"count(*) from cadangan_database"*) echo ${options.open ?? 0};;
esac
`, { mode: 0o755 });
    const backup = path.join(dir, 'backup-stub.sh');
    writeFileSync(backup, `#!/bin/sh\necho "$BK_BACKUP_KIND" >> "${dir}/backups.log"\n`, { mode: 0o755 });
    const result = spawnSync('bash', [path.join(root, 'deploy/backup-scheduled.sh')], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, TZ: 'UTC', BK_DATA_DIR: dir, BK_SKIP_MOUNT_CHECK: '1', BK_NOW: String(options.now ?? NOW), BK_ETC_DIR: path.join(dir, 'etc'), BK_PG_AS: stub, BK_BACKUP_COMMAND: backup },
    });
    const read = (name: string) => (existsSync(path.join(dir, name)) ? readFileSync(path.join(dir, name), 'utf8') : '');
    return { result, backups: read('backups.log').trim().split('\n').filter(Boolean), sql: read('sql.log'), state: read('backup/.last-scheduled-slot').trim() };
  };

  it('starts one daily backup when a slot has passed since the last one it started', () => {
    const { result, backups, state } = run({ state: at(1, 30) });
    expect(result.status, result.stderr).toBe(0);
    expect(backups).toEqual(['harian']);
    expect(state).toBe(String(at(11, 30)));
  });

  it('does nothing before the next slot, and tells the menu it is alive, how much disk is free, and the database size', () => {
    const { result, backups, sql } = run({ state: at(11, 30) });
    expect(result.status, result.stderr).toBe(0);
    expect(backups).toEqual([]);
    expect(sql).toMatch(/update pengaturan_cadangan set penjadwal_hidup_pada = now\(\)[^\n]* size=4242/);
    expect(sql).toMatch(/ free=\d+/);
  });

  it('on its first run only notes the slot that just passed, without making up for it', () => {
    const { backups, state } = run({ state: null });
    expect(backups).toEqual([]);
    expect(state).toBe(String(at(11, 30)));
  });

  it('catches up once for a slot that came while the server was off, not once per slot missed', () => {
    const { backups } = run({ state: at(18, 30, 13) });
    expect(backups).toEqual(['harian']);
  });

  it('before the first hour of the day, the slot is last evening\'s', () => {
    const { backups, state } = run({ now: at(0, 30), state: at(11, 30, 15) });
    expect(backups).toEqual(['harian']);
    expect(state).toBe(String(at(18, 30, 15)));
  });

  it('waits while a backup or a request is already running, and tries again next minute', () => {
    const { backups, state } = run({ state: at(1, 30), open: 1 });
    expect(backups).toEqual([]);
    expect(state).toBe(String(at(1, 30)));
  });

  it('does nothing when the schedule is off', () => {
    expect(run({ settings: 'false|01:30,11:30,18:30', state: at(1, 30) }).backups).toEqual([]);
  });

  it('does nothing with a settings row that is not exactly a list of hours, and never runs it as shell', () => {
    for (const bad of ['true|25:00', 'true|1:30', 'true|', 'true|01:30;touch /tmp/x', 'true|01:30,01:31,01:32,01:33,01:34,01:35,01:36', 'perhaps|01:30', '']) {
      const { result, backups } = run({ settings: bad, state: at(1, 30) });
      expect(result.status, `${bad}: ${result.stderr}`).toBe(0);
      expect(backups, bad).toEqual([]);
    }
  });

  it('is run every minute by a timer, and the fixed three-a-day timer is gone', () => {
    expect(read('deploy/systemd/bakulanku-backup-scheduled.timer')).toMatch(/OnUnitActiveSec=1min/);
    expect(read('deploy/systemd/bakulanku-backup-scheduled.service')).toMatch(/ExecStart=@BASE_DIR@\/src\/deploy\/backup-scheduled\.sh/);
    expect(existsSync(path.join(root, 'deploy/systemd/bakulanku-backup.timer'))).toBe(false);
    const update = read('deploy/update.sh');
    expect(update).toMatch(/systemctl disable --now bakulanku-backup\.timer/);
    expect(update).toMatch(/systemctl enable --quiet --now bakulanku-backup-scheduled\.timer/);
  });
});

describe('verify-backup.sh, the check asked for in the menu', () => {
  const ID = '11111111-2222-4333-8444-555555555555';
  const NAME = 'bakulanku-20261216-013000.dump';
  const sha = (text: string) => createHash('sha256').update(text).digest('hex');

  const run = (options: { name?: string; size?: number; sha?: string; content?: string | null; restoreOk?: boolean; row?: string | null } = {}) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'bk-verify-'));
    mkdirSync(path.join(dir, 'backup/db'), { recursive: true });
    const content = options.content === undefined ? 'dump-bytes' : options.content;
    if (content !== null) writeFileSync(path.join(dir, 'backup/db', path.basename(options.name ?? NAME)), content);
    const row = options.row === undefined ? `${ID}|${options.name ?? NAME}|${options.size ?? 10}|${options.sha ?? sha('dump-bytes')}` : options.row;
    const stub = path.join(dir, 'pg-stub.sh');
    writeFileSync(stub, `#!/bin/sh
if [ "$1" = pg_restore ]; then cat > /dev/null; exit ${options.restoreOk === false ? 1 : 0}; fi
sql=$(cat)
echo "$sql $*" >> "${dir}/sql.log"
case "$sql" in
*"where verifikasi_status = 'diminta'"*) ${row ? `echo '${row}'` : ':'};;
esac
`, { mode: 0o755 });
    const result = spawnSync('bash', [path.join(root, 'deploy/verify-backup.sh')], {
      encoding: 'utf8', env: { PATH: process.env.PATH, BK_DATA_DIR: dir, BK_SKIP_MOUNT_CHECK: '1', BK_ETC_DIR: path.join(dir, 'etc'), BK_PG_AS: stub },
    });
    const sql = existsSync(path.join(dir, 'sql.log')) ? readFileSync(path.join(dir, 'sql.log'), 'utf8') : '';
    return { result, sql, answer: /result=(lolos|gagal)/.exec(sql)?.[1] ?? null, note: /note=([^\n]*)/.exec(sql)?.[1] ?? '' };
  };

  it('passes a backup whose file is there with the recorded size and checksum and a readable table of contents', () => {
    const { result, answer, note, sql } = run();
    expect(result.status, result.stderr).toBe(0);
    expect(answer).toBe('lolos');
    expect(note).toMatch(/checksum, dan isi cocok/);
    expect(sql).toMatch(/verifikasi_status = 'berjalan'/);
  });

  it('passes an older backup that has no checksum, and says the checksum was not checked', () => {
    const { answer, note } = run({ sha: '' });
    expect(answer).toBe('lolos');
    expect(note).toMatch(/Checksum tidak dicek/);
  });

  it('fails a file that is gone, of another size, with another checksum, or that pg_restore cannot read', () => {
    expect(run({ content: null })).toMatchObject({ answer: 'gagal' });
    expect(run({ size: 99 }).note).toMatch(/Ukuran berkas/);
    expect(run({ sha: sha('other') }).note).toMatch(/Checksum berkas berubah/);
    expect(run({ restoreOk: false }).note).toMatch(/tidak bisa dibaca/);
  });

  it('does nothing when nobody asked, and refuses a name that is not a backup file', () => {
    const none = run({ row: null });
    expect(none.result.status).toBe(0);
    expect(none.answer).toBeNull();
    for (const name of ['../../etc/passwd', 'bakulanku-x.dump', 'lain-20261216-013000.dump']) {
      const bad = run({ name, content: 'dump-bytes' });
      expect(bad.answer, name).toBe('gagal');
      expect(bad.note, name).toMatch(/Nama berkas tidak dikenal/);
    }
  });

  it('is called by backup-request.sh, which the timer runs every 10 seconds so the admin does not wait long', () => {
    expect(read('deploy/backup-request.sh')).toMatch(/\.\/verify-backup\.sh/);
    const timer = read('deploy/systemd/bakulanku-backup-request.timer');
    expect(timer).toMatch(/^OnUnitActiveSec=10s$/m);
    expect(timer).toMatch(/^AccuracySec=1s$/m);
  });
});
