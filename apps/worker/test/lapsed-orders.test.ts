/** Orders nobody confirmed or paid for are cancelled by the system and the buyer is told, through the worker's restricted role. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { scheduledTasks } from '../src/jobs/scheduled';

let t: TestDatabase;
let storeId: string;
const NOW = new Date('2026-12-12T10:00:00Z');
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  storeId = (await createStoreWithData(t.owner.db, 'lapsed', market.id)).storeId;
});
afterAll(async () => t?.drop());

describe('lapsed orders', () => {
  it('runs every ten minutes, cancels what lapsed, and tells only those buyers', async () => {
    const sent: { to: string; text: string }[] = [];
    const lines: string[] = [];
    const task = scheduledTasks(t.app.db, {
      sender: { provider: 'test', sendText: async (m: { to: string; text: string }) => { sent.push(m); return { messageId: 'x' }; } } as never,
      webUrl: 'https://x.id', now: () => NOW,
    }, (line) => lines.push(line)).batalkan_pesanan_kedaluwarsa!;
    expect(task.pattern).toBe('*/10 * * * *');
    const make = async (phone: string, createdAt: Date) => (await t.owner.db.insert(s.orders).values({
      storeId, buyerName: 'Rina', buyerPhone: phone, source: 'web', estimatedTotal: 1000, trackingTokenHash: randomUUID(), createdAt,
    }).returning())[0]!;
    const old = await make('+6281299900001', ago(90));
    const fresh = await make('+6281299900002', ago(5));
    await task.run();
    expect((await t.owner.db.select().from(s.orders).where(eq(s.orders.id, old.id)))[0]).toMatchObject({ status: 'dibatalkan', cancelledBy: 'sistem' });
    expect((await t.owner.db.select().from(s.orders).where(eq(s.orders.id, fresh.id)))[0]!.status).toBe('baru');
    // The store fixture has an order of its own, made at the real clock; only the two made here are of interest.
    expect(sent.map((m) => m.to)).toContain('+6281299900001');
    expect(sent.map((m) => m.to)).not.toContain('+6281299900002');
    expect(sent.find((m) => m.to === '+6281299900001')!.text).toContain(old.code);
    expect(lines.join('\n')).not.toContain('81299900001');
    sent.length = 0;
    await task.run();
    expect(sent).toEqual([]);
  });

  it('tells how each message ended, so the admin sees the gateway even when the queue is quiet', async () => {
    const results: { ok: boolean; gatewayFault: boolean; final: boolean }[] = [];
    let fail = false;
    const task = scheduledTasks(t.app.db, {
      sender: { provider: 'test', sendText: async () => { if (fail) throw new Error('network'); return { messageId: 'x' }; } } as never,
      webUrl: 'https://x.id', now: () => NOW, report: async (r) => { results.push(r); },
    }, () => {}).batalkan_pesanan_kedaluwarsa!;
    const make = async (phone: string) => (await t.owner.db.insert(s.orders).values({
      storeId, buyerName: 'Rina', buyerPhone: phone, source: 'web', estimatedTotal: 1000, trackingTokenHash: randomUUID(), createdAt: ago(90),
    }).returning())[0]!;
    await make('+6281299900011');
    await task.run();
    expect(results.filter((r) => r.ok)).not.toHaveLength(0);
    results.length = 0;
    fail = true;
    await make('+6281299900012');
    await task.run();
    expect(results).toContainEqual(expect.objectContaining({ ok: false, gatewayFault: true, final: true, kind: 'pesanan', reason: 'Error' }));
    // Only a code, never the text or the number.
    expect(JSON.stringify(results)).not.toMatch(/\+62|network/);
  });
});
