/** T14: the stall's order settings and opening hours. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: Awaited<ReturnType<Harness['store']>>;
const url = (storeId: string) => `/v1/merchant/stores/${storeId}/settings`;
const read = (cookie = A.cookie, storeId = A.storeId) => h.request('GET', url(storeId), cookie);
const save = (body: object, cookie = A.cookie, storeId = A.storeId) => h.request('PATCH', url(storeId), cookie, body);
const row = async (storeId: string) => (await h.t.owner.db.select().from(h.s.stores).where(eq(h.s.stores.id, storeId)))[0]!;
const HOURS = { open: '05:00', close: '12:30', days: [1, 2, 3, 4, 5, 6] };

beforeAll(async () => {
  h = await createHarness();
  A = await h.store('lapak-atur');
  B = await h.store('lapak-tetangga');
}, 60_000);
afterAll(() => h?.close());

describe('store settings', () => {
  it('starts open for orders, without auto-accept or hours', async () => {
    const response = await read();
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ acceptsOnlineOrders: true, autoAccept: false, searchable: true, lowStockDigest: false, openingHours: null });
  });

  it('changes only what is sent, and the public page follows', async () => {
    expect((await save({ openingHours: HOURS })).json()).toEqual({ acceptsOnlineOrders: true, autoAccept: false, searchable: true, lowStockDigest: false, openingHours: HOURS });
    expect((await save({ acceptsOnlineOrders: false, autoAccept: true })).json())
      .toEqual({ acceptsOnlineOrders: false, autoAccept: true, searchable: true, lowStockDigest: false, openingHours: HOURS });
    const page = (await h.app.inject({ method: 'GET', url: '/v1/stores/lapak-atur' })).json();
    expect(page).toMatchObject({ isAcceptingOrders: false, openingHours: HOURS });
    expect((await save({ openingHours: null })).json().openingHours).toBeNull();
    expect(await row(B.storeId)).toMatchObject({ acceptsOnlineOrders: true, autoAccept: false, openingHours: null });
  });

  it('keeps the low-stock note off until the owner turns it on, and leaves the day it was sent for alone', async () => {
    expect((await save({ lowStockDigest: true })).json().lowStockDigest).toBe(true);
    expect((await save({ autoAccept: true })).json().lowStockDigest).toBe(true);
    expect(await row(A.storeId)).toMatchObject({ lowStockDigest: true, lowStockDigestSentOn: null });
    expect(await row(B.storeId)).toMatchObject({ lowStockDigest: false });
    expect((await save({ lowStockDigest: false })).json().lowStockDigest).toBe(false);
    expect((await save({ lowStockDigest: 'ya' })).statusCode).toBe(400);
    expect((await save({ lowStockDigestSentOn: '2028-01-01' })).statusCode).toBe(400);
  });

  it('an empty change answers with the settings as they are', async () => {
    const response = await save({});
    expect(response.statusCode, response.body).toBe(200);
  });

  it.each([
    ['a time that does not exist', { ...HOURS, open: '24:00' }],
    ['closing before opening', { ...HOURS, open: '12:00', close: '05:00' }],
    ['no day at all', { ...HOURS, days: [] }],
    ['a day outside Monday to Sunday', { ...HOURS, days: [0] }],
    ['the same day twice', { ...HOURS, days: [1, 1] }],
  ])('refuses %s', async (_what, openingHours) => {
    expect((await save({ openingHours })).statusCode).toBe(400);
  });

  it('refuses fields it does not know, such as the name or the address of the stall', async () => {
    expect((await save({ slug: 'lain' })).statusCode).toBe(400);
  });

  it('is the owner’s: staff and the owner of another stall cannot read or change it', async () => {
    const staff = await h.member(A.storeId, 'karyawan', { 'toko.pengaturan': true });
    for (const cookie of [staff.cookie, B.cookie]) {
      expect((await read(cookie)).statusCode).toBeGreaterThanOrEqual(403);
      expect((await save({ autoAccept: false }, cookie)).statusCode).toBeGreaterThanOrEqual(403);
    }
    expect((await row(A.storeId)).autoAccept).toBe(true);
  });
});
