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

describe('a task that fails', () => {
  it('logs what broke without the values the query carried', async () => {
    const error = await t.app.db.execute(sql`select ${'+6281234567890'}::int`).then(() => undefined, (e: unknown) => e);
    const line = describeFailure('7', error);
    expect(line).toContain('job 7 failed');
    expect(line).toContain('22003');
    expect(line).not.toContain('81234567890');
  });
});
