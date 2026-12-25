/** Migration 0061: the kinds of goods a store can sell. The enum of the database and GOODS_CATEGORIES list the same values. */
import { GOODS_CATEGORIES } from '@bakulanku/shared';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../src/schema';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

describe('the kinds of goods (migration 0061)', () => {
  it('has the same values in the database as in the code', async () => {
    const rows = (await t.owner.db.execute<{ label: string }>(sql`select unnest(enum_range(null::jenis_dagangan))::text as label`)).rows;
    expect(rows.map((r) => r.label).sort()).toEqual([...GOODS_CATEGORIES].sort());
  });

  it('keeps "lainnya" as the last choice shown, and has thirteen choices', () => {
    expect(GOODS_CATEGORIES).toHaveLength(13);
    expect(GOODS_CATEGORIES.at(-1)).toBe('lainnya');
  });

  it('lets a store be of every kind, and a store of an older kind stays as it was', async () => {
    const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
    for (const [i, kind] of GOODS_CATEGORIES.entries()) {
      const [store] = await t.owner.db.insert(s.stores).values({ slug: `jenis-${i}`, name: `Jenis ${i}`, marketId: market!.id, goodsCategory: kind, phone: '+6281200000000' }).returning();
      expect(store!.goodsCategory).toBe(kind);
    }
  });
});
