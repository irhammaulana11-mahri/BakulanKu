/** T28 (O-4): the daily task really removes old data, through the restricted role the worker runs as. */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { describeFailure, scheduledTasks } from '../src/jobs/scheduled';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => t?.drop());

describe('the nightly cleanup', () => {
  it('runs every night and reports how much it removed, without any personal data', async () => {
    const user = await createUser(t.owner.db, 'Orang');
    await t.owner.db.insert(s.sessions).values({ userId: user.id, tokenHash: 'lama', expiresAt: new Date('2026-01-01'), policy: 'pembeli' });
    const lines: string[] = [];
    const task = scheduledTasks(t.app.db, { sender: { provider: 'test', sendText: async () => ({ messageId: 'x' }) } as never, webUrl: 'https://x.id' }, (line) => lines.push(line)).bersihkan_data!;
    expect(task.pattern).toMatch(/^\d+ \d+ \* \* \*$/);
    await task.run();
    expect((await t.owner.db.execute(sql`select count(*)::int as n from sesi`)).rows[0]).toEqual({ n: 0 });
    expect(lines).toEqual(['Data lama dibersihkan: 1 sesi, 0 pendaftaran']);
  });
});

describe('the nightly cleanup of session rows', () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

  it('removes a session row, with its device hash and label, 30 days after it ended, and keeps newer and live ones', async () => {
    const user = await createUser(t.owner.db, 'Perangkat');
    const row = (tokenHash: string, expiresAt: Date, revokedAt: Date | null = null) => ({
      userId: user.id, tokenHash, expiresAt, revokedAt, policy: 'pemilik' as const, deviceHash: `hash-${tokenHash}`, deviceLabel: 'Chrome di Android',
    });
    await t.owner.db.insert(s.sessions).values([
      row('lewat-31-hari', daysAgo(31)),
      row('keluar-31-hari', new Date(Date.now() + 5 * 86_400_000), daysAgo(31)),
      row('lewat-29-hari', daysAgo(29)),
      row('keluar-29-hari', new Date(Date.now() + 5 * 86_400_000), daysAgo(29)),
      row('masih-hidup', new Date(Date.now() + 5 * 86_400_000)),
    ]);
    const task = scheduledTasks(t.app.db, { sender: { provider: 'test', sendText: async () => ({ messageId: 'x' }) } as never, webUrl: 'https://x.id' }, () => {}).bersihkan_data!;
    await task.run();
    const left = (await t.owner.db.select({ hash: s.sessions.tokenHash }).from(s.sessions)).map((r) => r.hash).sort();
    expect(left).toEqual(['keluar-29-hari', 'lewat-29-hari', 'masih-hidup']);
  });
});

describe('a task that fails', () => {
  it('logs what broke without the values the query carried', async () => {
    const error = await t.app.db.execute(sql`select ${'+6281234567890'}::int`).then(() => undefined, (e: unknown) => e);
    const line = describeFailure('7', error);
    expect(line).toContain('job 7 failed');
    expect(line).toContain('22003');
    expect(line).not.toContain('81234567890');
  });
});
