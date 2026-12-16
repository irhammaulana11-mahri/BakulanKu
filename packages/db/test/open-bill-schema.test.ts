/** Migration 0054: the foundations of the Kasir open bill (status, cancelled item status, add key). */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  A = await createStoreWithData(t.owner.db, 'bill-a', market!.id);
});
afterAll(async () => t?.drop());

const enumValues = async (type: string) =>
  (await t.owner.db.execute<{ v: string }>(sql`select enumlabel as v from pg_enum e join pg_type ty on ty.oid = e.enumtypid
    where ty.typname = ${type} order by e.enumsortorder`)).rows.map((r) => r.v);

describe('open bill schema', () => {
  it('adds bill_terbuka right after baru and dibatalkan to the item status', async () => {
    const statuses = await enumValues('status_pesanan');
    expect(statuses).toContain('bill_terbuka');
    expect(statuses.indexOf('bill_terbuka')).toBe(statuses.indexOf('baru') + 1);
    expect(await enumValues('status_item')).toContain('dibatalkan');
  });

  it('has a nullable item_pesanan.kunci_tambah', async () => {
    const { rows } = await t.owner.db.execute<{ is_nullable: string; data_type: string }>(sql`
      select is_nullable, data_type from information_schema.columns
      where table_name = 'item_pesanan' and column_name = 'kunci_tambah'`);
    expect(rows).toEqual([{ is_nullable: 'YES', data_type: 'text' }]);
    const [item] = await t.owner.db.select().from(s.orderItems).where(eq(s.orderItems.orderId, A.orderId));
    expect(item!.addKey).toBeNull();
  });

  it('lets the app role insert a Kasir bill_terbuka order and finish it', async () => {
    const context = { userId: A.owner.id, storeId: A.storeId };
    const id = await withContext(t.app.db, context, async (tx) => {
      const [row] = await tx.insert(s.orders).values({
        storeId: A.storeId, buyerName: 'Bu Ani', buyerPhone: '-', source: 'kasir', status: 'bill_terbuka',
        estimatedTotal: 0, finalTotal: 0, trackingTokenHash: 'bill-token-1',
      }).returning();
      return row!.id;
    });
    const [open] = await t.owner.db.select().from(s.orders).where(eq(s.orders.id, id));
    expect(open!.status).toBe('bill_terbuka');
    await withContext(t.app.db, context, (tx) =>
      tx.update(s.orders).set({ status: 'selesai', completedAt: new Date() }).where(eq(s.orders.id, id)));
    const [done] = await t.owner.db.select().from(s.orders).where(eq(s.orders.id, id));
    expect(done!.status).toBe('selesai');
  });
});
