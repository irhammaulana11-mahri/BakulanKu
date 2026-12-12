/** Migration 0035: an add-on order joins an order that is not ready yet, and is guarded by the database. */
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: Awaited<ReturnType<typeof createStoreWithData>>;
let n = 0;
const phone = () => `+62812960${String(++n).padStart(5, '0')}`;
const causeOf = (promise: Promise<unknown>) => promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
async function order(store = A, over: Partial<typeof s.orders.$inferInsert> = {}) {
  const token = randomUUID();
  const [row] = await t.owner.db.insert(s.orders).values({
    storeId: store.storeId, buyerName: 'Rina', buyerPhone: phone(), source: 'web', estimatedTotal: 1000, trackingTokenHash: token, ...over,
  }).returning();
  return { ...row!, token };
}
const addOn = (parent: Awaited<ReturnType<typeof order>>, over: Partial<typeof s.orders.$inferInsert> = {}) =>
  order(A, { buyerPhone: parent.buyerPhone, parentOrderId: parent.id, ...over });

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  A = await createStoreWithData(t.owner.db, 'tambah-a', market.id);
  B = await createStoreWithData(t.owner.db, 'tambah-b', market.id);
});
afterAll(async () => t?.drop());

describe('an add-on order', () => {
  it('joins an order that is not ready, with its own code, and takes the number confirmation of the first', async () => {
    const parent = await order();
    await t.owner.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.konfirmasi_nomor', '1', true)`);
      await tx.execute(sql`update pesanan set nomor_dikonfirmasi_pada = now() where id = ${parent.id}`);
    });
    const child = await addOn(parent);
    expect(child.parentOrderId).toBe(parent.id);
    expect(child.code).not.toBe(parent.code);
    expect(child.phoneConfirmedAt).not.toBeNull();
    const lonely = await order();
    expect((await addOn(lonely)).phoneConfirmedAt).toBeNull();
  });

  it('is refused for another number, another store, an add-on of an add-on, a ready or finished order, and a Kasir sale', async () => {
    const parent = await order();
    expect(await causeOf(order(A, { buyerPhone: phone(), parentOrderId: parent.id }))).toMatch(/cannot take an add-on/);
    expect(await causeOf(order(B, { buyerPhone: parent.buyerPhone, parentOrderId: parent.id }))).toMatch(/foreign key|order not found/);
    const child = await addOn(parent);
    expect(await causeOf(addOn(child))).toMatch(/cannot take an add-on/);
    const ready = await order(A, { status: 'siap_diambil', finalTotal: 1000, pickupCode: '1234' });
    expect(await causeOf(addOn(ready))).toMatch(/too far along/);
    const done = await order(A, { status: 'selesai', finalTotal: 1000, completedAt: new Date() });
    expect(await causeOf(addOn(done))).toMatch(/too far along/);
    const pos = await order(A, { source: 'kasir', status: 'selesai', finalTotal: 1000, completedAt: new Date() });
    expect(await causeOf(addOn(pos))).toMatch(/cannot take an add-on/);
  });

  it('is at most 3 per order, and does not count among the number’s open orders', async () => {
    const parent = await order();
    for (let i = 0; i < 3; i++) await addOn(parent);
    expect(await causeOf(addOn(parent))).toMatch(/too many add-ons/);
    const r = await t.app.db.transaction(async (tx) => (await tx.execute<{ r: string | null }>(sql`
      select batas_pesanan_nomor(${A.storeId}, ${parent.buyerPhone}, 2, 2, 90, now()) as r`)).rows[0]!.r);
    expect(r).toBeNull();
  });

  it('shows the first order and its add-ons to whoever holds the link, and to nobody else', async () => {
    const parent = await order();
    const child = await addOn(parent);
    const links = (token: string, id: string) => withContext(t.app.db, { orderTokenHash: token }, async (tx) =>
      (await tx.execute<{ arah: string; kode: string }>(sql`select arah, kode from tautan_pesanan(${id})`)).rows);
    expect(await links(parent.token, parent.id)).toEqual([{ arah: 'tambahan', kode: child.code }]);
    expect(await links(child.token, child.id)).toEqual([{ arah: 'induk', kode: parent.code }]);
    expect(await links(randomUUID(), parent.id)).toEqual([]);
    expect(await t.owner.db.select().from(s.orders).where(eq(s.orders.parentOrderId, parent.id))).toHaveLength(1);
  });
});
