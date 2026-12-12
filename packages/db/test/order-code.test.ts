/** A short, hard-to-guess code per order, and the lookup by code and the buyer's own number. */
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let storeId: string;
const PHONE = '+6281234500001';
const CODE = /^BK-[A-HJ-KM-NP-Z2-9]{6}$/;

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  storeId = (await createStoreWithData(t.owner.db, 'kode-pesanan', market!.id)).storeId;
});
afterAll(async () => t?.drop());

const place = async (extra: Partial<typeof s.orders.$inferInsert> = {}) => {
  const [row] = await t.owner.db.insert(s.orders).values({
    storeId, buyerName: 'Rina', buyerPhone: PHONE, source: 'web', estimatedTotal: 1000,
    trackingTokenHash: randomUUID(), idempotencyKey: randomUUID(), ...extra,
  }).returning();
  return row!;
};
type Found = { id: string; toko_id: string; idempotency_key: string | null; token_lacak_hash: string };
const find = (code: string, phone: string) => withContext(t.app.db, {}, async (tx) =>
  (await tx.execute<Found>(sql`select * from cari_pesanan_kode(${code}, ${phone})`)).rows);

describe('order code', () => {
  it('is made by the database for every order: BK- and six letters or digits without look-alikes', async () => {
    for (let i = 0; i < 5; i++) expect((await place()).code).toMatch(CODE);
  });

  it('differs between orders', async () => {
    const rows = await t.owner.db.insert(s.orders).values(Array.from({ length: 300 }, () => ({
      storeId, buyerName: 'Rina', buyerPhone: PHONE, source: 'web' as const, estimatedTotal: 1000, trackingTokenHash: randomUUID(),
    }))).returning({ code: s.orders.code });
    expect(new Set(rows.map((r) => r.code)).size).toBe(300);
  });

  it('cannot be set twice or left out of the table: unique and never empty', async () => {
    const first = await place();
    await expect(place({ code: first.code })).rejects.toThrow();
    await expect(place({ code: 'bk-abc234' })).rejects.toThrow();
  });
});

describe('finding an order by its code and the buyer’s number', () => {
  it('answers the order of that number, for a buyer who is not logged in', async () => {
    const order = await place();
    const [found] = await find(order.code, PHONE);
    expect(found).toMatchObject({ id: order.id, toko_id: storeId, idempotency_key: order.idempotencyKey, token_lacak_hash: order.trackingTokenHash });
  });

  it('takes the code in any case and with spaces, but only with the number that ordered', async () => {
    const order = await place();
    expect(await find(` ${order.code.toLowerCase()} `, PHONE)).toHaveLength(1);
    expect(await find(order.code, '+6281234599999')).toEqual([]);
    expect(await find('BK-AAAAAA', PHONE)).toEqual([]);
  });

  it('does not find a sale at the stall, which has no buyer number', async () => {
    const sale = await place({ source: 'kasir', buyerPhone: '-' });
    expect(await find(sale.code, '-')).toEqual([]);
  });

  it('gives nothing else: no list, no other order of the same number', async () => {
    const a = await place();
    await place();
    expect((await find(a.code, PHONE)).map((r) => r.id)).toEqual([a.id]);
    const direct = await withContext(t.app.db, {}, (tx) => tx.select().from(s.orders));
    expect(direct).toEqual([]);
  });
});
