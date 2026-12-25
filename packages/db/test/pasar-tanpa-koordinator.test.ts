/** Migration 0069: the market coordinator was dropped from the product, so its column is gone and nothing else changed. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => t?.drop());

describe('pasar without a coordinator', () => {
  it('has no koordinator_user_id column, and no foreign key that mentions it', async () => {
    const columns = await t.owner.db.execute<{ column_name: string }>(sql`
      select column_name from information_schema.columns where table_name = 'pasar' order by column_name`);
    expect(columns.rows.map((r) => r.column_name)).toEqual(['dibuat_pada', 'id', 'kode_referral', 'kota', 'nama']);
    const keys = await t.owner.db.execute<{ conname: string }>(sql`
      select conname from pg_constraint where conrelid = 'pasar'::regclass and contype = 'f'`);
    expect(keys.rows).toEqual([]);
  });

  it('still lets the app role rename a market, and nothing but the columns it was always given', async () => {
    const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar Lama', city: 'Kota' }).returning();
    const admin = await createUser(t.owner.db, 'Admin', true);
    await withContext(t.app.db, { userId: admin.id }, (tx) => tx.update(s.markets)
      .set({ name: 'Pasar Baru', city: 'Kota Baru', referralCode: 'KODE-1' }).where(eq(s.markets.id, market!.id)));
    const [after] = await t.owner.db.select().from(s.markets).where(eq(s.markets.id, market!.id));
    expect(after).toMatchObject({ name: 'Pasar Baru', city: 'Kota Baru', referralCode: 'KODE-1' });
  });
});
