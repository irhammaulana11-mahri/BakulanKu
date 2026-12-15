/** A store with no completed order in 90 days is turned off by the system, and its owner is told over WhatsApp. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { scheduledTasks } from '../src/jobs/scheduled';

let t: TestDatabase;
let marketId: string;
const NOW = new Date('2026-12-16T10:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

beforeAll(async () => {
  t = await createTestDatabase();
  marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar Pasif', city: 'Kota' }).returning())[0]!.id;
});
afterAll(async () => t?.drop());

async function makeStore(slug: string, createdAt: Date) {
  const owner = await createUser(t.owner.db, `Owner ${slug}`);
  const [store] = await t.owner.db.insert(s.stores)
    .values({ slug, name: slug, marketId, goodsCategory: 'sayur_buah', phone: owner.phone, createdAt }).returning();
  await t.owner.db.insert(s.memberships).values({ userId: owner.id, storeId: store!.id, role: 'pemilik' });
  return { owner, storeId: store!.id };
}

async function makeOrder(storeId: string, status: 'baru' | 'selesai', completedAt: Date | null) {
  await t.owner.db.insert(s.orders).values({
    storeId, buyerName: 'Pembeli', buyerPhone: '+6281200009999', source: 'web', status,
    estimatedTotal: 10000, finalTotal: status === 'selesai' ? 10000 : null, trackingTokenHash: randomUUID(), completedAt,
  });
}

describe('nonaktifkan_toko_pasif', () => {
  it('runs once a day and leaves a store with a recent completed order alone', async () => {
    const { storeId } = await makeStore('toko-aktif', daysAgo(200));
    await makeOrder(storeId, 'selesai', daysAgo(10));
    const sent: { to: string; text: string }[] = [];
    const task = scheduledTasks(t.app.db, {
      sender: { provider: 'test', sendText: async (m: { to: string; text: string }) => { sent.push(m); return { messageId: 'x' }; } } as never,
      webUrl: 'https://x.id', now: () => NOW,
    }, () => {}).nonaktifkan_toko_pasif!;
    expect(task.pattern).toBe('0 4 * * *');
    await task.run();
    expect((await t.owner.db.select().from(s.stores).where(eq(s.stores.id, storeId)))[0]!.status).toBe('aktif');
    expect(sent).toEqual([]);
  });

  it('turns off a store whose last completed order is older than 90 days, and tells the owner', async () => {
    const { owner, storeId } = await makeStore('toko-lama', daysAgo(200));
    await makeOrder(storeId, 'selesai', daysAgo(95));
    const sent: { to: string; text: string }[] = [];
    const lines: string[] = [];
    const task = scheduledTasks(t.app.db, {
      sender: { provider: 'test', sendText: async (m: { to: string; text: string }) => { sent.push(m); return { messageId: 'x' }; } } as never,
      webUrl: 'https://x.id', now: () => NOW,
    }, (line) => lines.push(line)).nonaktifkan_toko_pasif!;
    await task.run();
    const row = (await t.owner.db.select().from(s.stores).where(eq(s.stores.id, storeId)))[0]!;
    expect(row.status).toBe('nonaktif');
    expect(row.deactivatedBy).toBe('sistem');
    expect(row.deactivationReason).toContain('90 hari');
    expect(sent.map((m) => m.to)).toEqual([owner.phone]);
    const audit = (await t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.storeId, storeId)))[0]!;
    expect(audit).toMatchObject({ action: 'toko.dinonaktifkan_otomatis', actorUserId: null, actorRole: 'sistem' });
    expect(lines.join('\n')).not.toContain(owner.phone);
    // A second run the same day finds nothing left to turn off: no second message.
    sent.length = 0;
    await task.run();
    expect(sent).toEqual([]);
  });

  it('turns off a store that never had a completed order, counting from when it was made', async () => {
    const { storeId } = await makeStore('toko-baru-mati', daysAgo(91));
    await makeOrder(storeId, 'baru', null);
    const task = scheduledTasks(t.app.db, {
      sender: { provider: 'test', sendText: async () => ({ messageId: 'x' }) } as never, webUrl: 'https://x.id', now: () => NOW,
    }, () => {}).nonaktifkan_toko_pasif!;
    await task.run();
    expect((await t.owner.db.select().from(s.stores).where(eq(s.stores.id, storeId)))[0]!.status).toBe('nonaktif');
  });

  it('leaves a store made less than 90 days ago, with no orders yet, alone', async () => {
    const { storeId } = await makeStore('toko-baru-hidup', daysAgo(10));
    const task = scheduledTasks(t.app.db, {
      sender: { provider: 'test', sendText: async () => ({ messageId: 'x' }) } as never, webUrl: 'https://x.id', now: () => NOW,
    }, () => {}).nonaktifkan_toko_pasif!;
    await task.run();
    expect((await t.owner.db.select().from(s.stores).where(eq(s.stores.id, storeId)))[0]!.status).toBe('aktif');
  });
});
