/** Auto-accept runs in the buyer's request, so the database checks everything itself. */
import { randomUUID } from 'node:crypto';
import { canAcceptDirectly } from '@bakulanku/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  A = await createStoreWithData(t.owner.db, 'otomatis-a', market!.id);
  await setAutoAccept(true);
});
afterAll(async () => t?.drop());

const setAutoAccept = (autoAccept: boolean) =>
  t.owner.db.update(s.stores).set({ autoAccept }).where(eq(s.stores.id, A.storeId));

async function packaged(stock: string) {
  const [product] = await t.owner.db.insert(s.products)
    .values({ storeId: A.storeId, name: 'Mi', kind: 'kemasan', unit: 'pcs', tracksStock: true }).returning();
  if (stock !== '0') {
    await t.owner.db.insert(s.stockMovements)
      .values({ storeId: A.storeId, productId: product!.id, kind: 'masuk', quantity: stock });
  }
  return product!.id;
}

type Line = { productId: string; quantity?: string; unitId?: string };
async function order(lines: Line[], paymentMethod: 'bayar_saat_ambil' | 'qris' = 'bayar_saat_ambil') {
  const tokenHash = randomUUID();
  const buyer: DbContext = { orderTokenHash: tokenHash };
  const id = await withContext(t.app.db, buyer, async (tx) => {
    const [row] = await tx.insert(s.orders).values({
      storeId: A.storeId, buyerName: 'Rina', buyerPhone: '+6281200000997', source: 'web', paymentMethod,
      estimatedTotal: lines.length * 3000, trackingTokenHash: tokenHash,
    }).returning();
    for (const line of lines) {
      await tx.insert(s.orderItems).values({
        orderId: row!.id, storeId: A.storeId, productId: line.productId, unitId: line.unitId, productName: 'Mi', unit: 'pcs',
        requestedQuantity: line.quantity ?? '1', unitPrice: 3000, estimatedSubtotal: 3000,
      });
    }
    return row!.id;
  });
  // A number the store does not know yet is confirmed by the buyer first (order-safety.test.ts); here it is already.
  await t.owner.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.konfirmasi_nomor', '1', true)`);
    await tx.execute(sql`update pesanan set nomor_dikonfirmasi_pada = now() where id = ${id}`);
  });
  return { id, buyer };
}

const accept = async (context: DbContext, orderId: string) => (await withContext(t.app.db, context, (tx) =>
  tx.execute(sql`select terima_otomatis_pesanan(${orderId}) as ok`))).rows[0]!.ok as boolean;
const orderRow = async (id: string) => (await t.owner.db.select().from(s.orders).where(eq(s.orders.id, id)))[0]!;

describe('accepting', () => {
  it.each([['bayar_saat_ambil', 'bayar_saat_ambil'], ['qris', 'menunggu_bayar']] as const)(
    'moves a %s order on at the stored prices', async (method, status) => {
      const placed = await order([{ productId: await packaged('5') }, { productId: await packaged('5') }], method);
      expect(await accept(placed.buyer, placed.id)).toBe(true);
      expect(await orderRow(placed.id)).toMatchObject({ status, finalTotal: 6000 });
      const items = await t.owner.db.select().from(s.orderItems).where(eq(s.orderItems.orderId, placed.id));
      expect(items.map((i) => [i.finalQuantity, i.finalSubtotal])).toEqual([['1.000', 3000], ['1.000', 3000]]);
    });

  it('happens once', async () => {
    const placed = await order([{ productId: await packaged('5') }]);
    expect(await accept(placed.buyer, placed.id)).toBe(true);
    expect(await accept(placed.buyer, placed.id)).toBe(false);
  });

  it('is only for the buyer’s own order', async () => {
    const mine = await order([{ productId: await packaged('5') }]);
    const theirs = await order([{ productId: await packaged('5') }]);
    await expect(accept(mine.buyer, theirs.id)).rejects.toThrow();
    await expect(accept({}, theirs.id)).rejects.toThrow();
    expect((await orderRow(theirs.id)).status).toBe('baru');
  });
});

describe('leaving the order for the merchant', () => {
  const stays = async (placed: { id: string; buyer: DbContext }) => {
    expect(await accept(placed.buyer, placed.id)).toBe(false);
    expect(await orderRow(placed.id)).toMatchObject({ status: 'baru', finalTotal: null });
  };

  it('when the store has it off', async () => {
    await setAutoAccept(false);
    await stays(await order([{ productId: await packaged('5') }]));
    await setAutoAccept(true);
  });

  it('when anything must be weighed or counted', async () => {
    await stays(await order([{ productId: await packaged('5') }, { productId: A.productId }]));
  });

  it('when the quantity is a fraction', async () => {
    await stays(await order([{ productId: await packaged('5'), quantity: '0.5' }]));
  });

  it('when the merchant marked it sold out', async () => {
    const productId = await packaged('5');
    const placed = await order([{ productId }]);
    await t.owner.db.update(s.products).set({ inStock: false }).where(eq(s.products.id, productId));
    await stays(placed);
  });

  it('when the order has no lines', async () => {
    await stays(await order([]));
  });

  it('when two units of one product add up to more than the stock', async () => {
    const productId = await packaged('41');
    const [box] = await t.owner.db.insert(s.productUnits)
      .values({ storeId: A.storeId, productId, name: 'dus', content: '40', price: 100_000 }).returning();
    await stays(await order([{ productId, unitId: box!.id }, { productId, quantity: '2' }]));
  });

  it.each([
    ['5', '5', true], ['5', '6', false], ['0', '1', false],
  ])('agrees with the shared rule for stock %s and quantity %s', async (stock, quantity, expected) => {
    const productId = await packaged(stock);
    const placed = await order([{ productId, quantity }]);
    expect(canAcceptDirectly([{ productId, kind: 'kemasan', quantity, unitContent: '1' }],
      { [productId]: { onHand: stock, reserved: '0', inStock: true } })).toBe(expected);
    expect(await accept(placed.buyer, placed.id)).toBe(expected);
  });
});

describe('competing orders', () => {
  it('do not both get the last items', async () => {
    for (let round = 0; round < 5; round++) {
      const productId = await packaged('3');
      const first = await order([{ productId, quantity: '2' }]);
      const second = await order([{ productId, quantity: '2' }]);
      const results = await Promise.all([accept(first.buyer, first.id), accept(second.buyer, second.id)]);
      expect(results.filter(Boolean)).toHaveLength(1);
    }
  });
});
