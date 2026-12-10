import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDemoData } from '../src/demo-data';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  await createUser(t.owner.db, 'Admin', true);
  await createStoreWithData(t.owner.db, 'sayur-bu-siti', market!.id); // what seed.ts makes
});
afterAll(async () => t?.drop());

describe('demo data', () => {
  it('fills stores, products, orders, stock and cash with rows the database accepts, and a second run changes nothing', async () => {
    expect(await seedDemoData(t.owner.db)).toBe('seeded');
    const db = t.owner.db;
    const count = async (table: typeof s.stores | typeof s.products | typeof s.orders | typeof s.stockMovements | typeof s.cashEntries) => (await db.select().from(table)).length;
    const before = { stores: await count(s.stores), products: await count(s.products), orders: await count(s.orders), moves: await count(s.stockMovements), cash: await count(s.cashEntries) };
    expect(before.stores).toBe(3);
    expect(before.orders).toBeGreaterThanOrEqual(5);
    // Stock moved through the ledger, so the balance row agrees with it.
    const [eggs] = await db.select().from(s.products).where(eq(s.products.name, 'Telur ayam'));
    const [balance] = await db.select().from(s.productStock).where(eq(s.productStock.productId, eggs!.id));
    expect(Number(balance!.onHand)).toBe(40);
    expect((await db.select().from(s.merchantRegistrations)).some((r) => r.status === 'menunggu_verifikasi')).toBe(true);
    expect(await seedDemoData(db)).toBe('already-present');
    expect({ stores: await count(s.stores), products: await count(s.products), orders: await count(s.orders), moves: await count(s.stockMovements), cash: await count(s.cashEntries) }).toEqual(before);
  });
});
