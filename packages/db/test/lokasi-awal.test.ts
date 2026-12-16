/** Migration 0056: initial locations for sellers outside a market. */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.drop(); });

describe('initial locations outside a market (migration 0056)', () => {
  it('gives Kraksaan a roadside and a shop-house location, once', async () => {
    const rows = (await t.owner.db.execute<{ nama: string; kota: string }>(sql`select nama, kota from pasar where kota = 'Kraksaan' order by nama`)).rows;
    expect(rows).toEqual([{ nama: 'Pinggir jalan', kota: 'Kraksaan' }, { nama: 'Ruko atau kios', kota: 'Kraksaan' }]);
  });
});
