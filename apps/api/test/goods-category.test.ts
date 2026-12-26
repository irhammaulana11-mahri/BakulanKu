/** The kind of store reaches the screens, so a laundry can say "layanan" and the others keep "barang". */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); }, 60_000);
afterAll(() => h?.close());

async function storeOf(slug: string, goodsCategory: 'jasa_laundry' | 'sayur_buah') {
  const store = await h.store(slug);
  await h.t.owner.db.update(h.s.stores).set({ goodsCategory }).where(eq(h.s.stores.id, store.storeId));
  return store;
}

describe('goodsCategory', () => {
  it('is in the owner\'s store list and on the public page of a laundry', async () => {
    const store = await storeOf('laundry-satu', 'jasa_laundry');
    const me = await h.request('GET', '/v1/me', store.cookie);
    expect(me.statusCode).toBe(200);
    expect(me.json().stores[0].goodsCategory).toBe('jasa_laundry');
    const page = await h.request('GET', '/v1/stores/laundry-satu', store.cookie);
    expect(page.statusCode).toBe(200);
    expect(page.json().goodsCategory).toBe('jasa_laundry');
  });

  it('says the kind of any other store too, so the screen can tell them apart', async () => {
    const store = await storeOf('sayur-satu', 'sayur_buah');
    const me = await h.request('GET', '/v1/me', store.cookie);
    expect(me.json().stores[0].goodsCategory).toBe('sayur_buah');
    const page = await h.request('GET', '/v1/stores/sayur-satu', store.cookie);
    expect(page.json().goodsCategory).toBe('sayur_buah');
  });
});
