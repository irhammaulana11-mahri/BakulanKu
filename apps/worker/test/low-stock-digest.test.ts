/** RSP-3B: the daily WhatsApp note about goods that run low, run as the worker login against a real database. */
import type { WhatsAppSender } from '@bakulanku/wa';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { scheduledTasks } from '../src/jobs/scheduled';

let t: TestDatabase;
let marketId: string;
let n = 0;
type Made = Awaited<ReturnType<typeof createStoreWithData>>;
type Sent = { to: string; text: string; idempotencyKey?: string };

const recorder = (fail = false) => {
  const sent: Sent[] = [];
  const sender = { provider: 'outbox', sendText: async (m: Sent) => { if (fail) throw new Error(`boom ${m.to}`); sent.push(m); return { messageId: 'x' }; } } as unknown as WhatsAppSender;
  return { sent, sender };
};
const run = async (at: string, sender: WhatsAppSender) => {
  const lines: string[] = [];
  await scheduledTasks(t.worker.db, { sender, webUrl: 'https://bakulanku.example', now: () => new Date(at) }, (l) => lines.push(l)).ringkasan_stok_menipis!.run();
  return lines;
};
/** A store with the note switched on (unless told otherwise) and goods with the given stock. */
async function store(goods: { name: string; onHand: string; minimum?: string | null; tracks?: boolean; active?: boolean }[], over: Partial<typeof s.stores.$inferInsert> = {}): Promise<Made> {
  const made = await createStoreWithData(t.owner.db, `toko-stok-${++n}`, marketId);
  await t.owner.db.update(s.stores).set({ lowStockDigest: true, ...over }).where(eq(s.stores.id, made.storeId));
  for (const g of goods) {
    const [row] = await t.owner.db.insert(s.products).values({
      storeId: made.storeId, name: g.name, kind: 'satuan', unit: 'pcs', tracksStock: g.tracks ?? true, isActive: g.active ?? true,
    }).returning();
    await t.owner.db.update(s.productStock).set({ onHand: g.onHand, minimum: g.minimum ?? null }).where(eq(s.productStock.productId, row!.id));
  }
  return made;
}
const toOwner = async (made: Made) => (await t.owner.db.select({ phone: s.users.phone }).from(s.users).where(eq(s.users.id, made.owner.id)))[0]!.phone;
// 2028-02-10 02:00 UTC is 09:00 in Jakarta; 2028-02-09 22:00 UTC is 05:00 on the 10th there.
const MORNING = '2028-02-10T02:00:00Z';

beforeAll(async () => {
  t = await createTestDatabase();
  marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!.id;
});
afterAll(async () => t?.drop());

describe('the daily low-stock note', () => {
  it('runs every hour, so every time zone gets it in its own morning', () => {
    expect(scheduledTasks(t.worker.db, { sender: recorder().sender, webUrl: 'x' }).ringkasan_stok_menipis!.pattern).toBe('0 * * * *');
  });

  it('goes to the owner once, with the counts, the first goods, a link and a fixed key, and not again the same day', async () => {
    const made = await store([
      { name: 'Gula', onHand: '0' }, { name: 'Tepung', onHand: '1.5', minimum: '5' }, { name: 'Aman', onHand: '9', minimum: '5' },
    ]);
    const first = recorder();
    const lines = await run(MORNING, first.sender);
    const mine = first.sent.filter((m) => m.idempotencyKey === `stok-${made.storeId}-2028-02-10`);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.to).toBe(await toOwner(made));
    expect(mine[0]!.text).toContain('1 barang habis, 1 barang hampir habis');
    expect(mine[0]!.text).toContain('• Gula: habis');
    expect(mine[0]!.text).toContain('• Tepung: sisa 1,5 pcs (batas 5 pcs)');
    expect(mine[0]!.text).not.toContain('Aman');
    expect(mine[0]!.text).toContain('https://bakulanku.example/pedagang/produk?stok=perhatian');
    // Only counts reach the log, never a number or the text.
    expect(lines.join('\n')).not.toContain(mine[0]!.to);
    expect(lines.join('\n')).not.toContain('Gula');

    const again = recorder();
    await run('2028-02-10T08:00:00Z', again.sender);
    expect(again.sent.filter((m) => m.idempotencyKey?.includes(made.storeId))).toHaveLength(0);
    const next = recorder();
    await run('2028-02-11T02:00:00Z', next.sender);
    expect(next.sent.filter((m) => m.idempotencyKey === `stok-${made.storeId}-2028-02-11`)).toHaveLength(1);
  });

  it('waits for 08:00 in the stall\'s own time zone', async () => {
    const jakarta = await store([{ name: 'A', onHand: '0' }]);
    const makassar = await store([{ name: 'B', onHand: '0' }], { timezone: 'Asia/Makassar' });
    // 00:30 UTC is 07:30 in Jakarta and 08:30 in Makassar.
    const early = recorder();
    await run('2028-03-01T00:30:00Z', early.sender);
    expect(early.sent.filter((m) => m.idempotencyKey?.includes(jakarta.storeId))).toHaveLength(0);
    expect(early.sent.filter((m) => m.idempotencyKey === `stok-${makassar.storeId}-2028-03-01`)).toHaveLength(1);
    const later = recorder();
    await run('2028-03-01T01:30:00Z', later.sender);
    expect(later.sent.filter((m) => m.idempotencyKey === `stok-${jakarta.storeId}-2028-03-01`)).toHaveLength(1);
  });

  it('says nothing when the switch is off, nothing runs low, the goods are not counted, or the store is off', async () => {
    const off = await store([{ name: 'A', onHand: '0' }], { lowStockDigest: false });
    const fine = await store([{ name: 'B', onHand: '9', minimum: '5' }]);
    const skipped = await store([{ name: 'C', onHand: '0', tracks: false }, { name: 'D', onHand: '0', active: false }]);
    const inactive = await store([{ name: 'E', onHand: '0' }], { status: 'nonaktif' });
    const out = recorder();
    await run('2028-04-01T03:00:00Z', out.sender);
    for (const made of [off, fine, skipped, inactive]) expect(out.sent.filter((m) => m.idempotencyKey?.includes(made.storeId))).toHaveLength(0);
  });

  it('lists ten goods at most, empty ones first, and says how many more there are', async () => {
    const goods = Array.from({ length: 12 }, (_, i) => ({ name: `Barang ${String(i).padStart(2, '0')}`, onHand: '1', minimum: '2' }));
    const made = await store([...goods, { name: 'Zzz habis', onHand: '0' }]);
    const out = recorder();
    await run('2028-05-01T03:00:00Z', out.sender);
    const text = out.sent.find((m) => m.idempotencyKey?.includes(made.storeId))!.text;
    expect(text).toContain('1 barang habis, 12 barang hampir habis');
    expect(text.indexOf('Zzz habis')).toBeLessThan(text.indexOf('Barang 00'));
    expect(text).toContain('…dan 3 barang lain.');
    expect(text).not.toContain('Barang 11');
  });

  it('uses up the day when sending fails, so a broken number is not tried every hour', async () => {
    const made = await store([{ name: 'F', onHand: '0' }]);
    const broken = recorder(true);
    await run('2028-06-01T03:00:00Z', broken.sender);
    const retry = recorder();
    await run('2028-06-01T05:00:00Z', retry.sender);
    expect(retry.sent.filter((m) => m.idempotencyKey?.includes(made.storeId))).toHaveLength(0);
    const [row] = await t.owner.db.select({ day: s.stores.lowStockDigestSentOn }).from(s.stores).where(eq(s.stores.id, made.storeId));
    expect(row!.day).toBe('2028-06-01');
  });
});

describe('the database side (worker only)', () => {
  it('lets only the worker ask who is due or mark a day, and the owner only the switch', async () => {
    const made = await store([{ name: 'G', onHand: '0' }]);
    await expect(t.app.pool.query('select * from stok_menipis_perlu_dikabari(now())')).rejects.toThrow(/permission denied/);
    await expect(t.app.pool.query('select tandai_ringkasan_stok($1, current_date)', [made.storeId])).rejects.toThrow(/permission denied/);
    await expect(t.app.pool.query('update toko set ringkasan_stok_terkirim = current_date where id = $1', [made.storeId])).rejects.toThrow(/permission denied/);
    await t.worker.pool.query('select tandai_ringkasan_stok($1, $2)', [made.storeId, '2028-07-02']);
    await t.worker.pool.query('select tandai_ringkasan_stok($1, $2)', [made.storeId, '2028-07-01']); // an earlier day changes nothing
    const [row] = await t.owner.db.select({ day: s.stores.lowStockDigestSentOn }).from(s.stores).where(eq(s.stores.id, made.storeId));
    expect(row!.day).toBe('2028-07-02');
  });
});
