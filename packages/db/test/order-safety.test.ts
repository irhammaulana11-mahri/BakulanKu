/** Migration 0034: confirming the buyer's number, orders that lapse, limits, blocked numbers, and no-shows. */
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: Awaited<ReturnType<typeof createStoreWithData>>;
let n = 0;
const NOW = new Date('2026-12-12T10:00:00Z');
const minutes = (m: number) => new Date(NOW.getTime() - m * 60_000);

type Tx = Parameters<Parameters<typeof withContext>[2]>[0];
const asBuyer = <T>(token: string, work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { orderTokenHash: token }, work);
const asOwner = <T>(store: typeof A, work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: store.owner.id, storeId: store.storeId }, work);
const asStaff = <T>(userId: string, store: typeof A, work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId, storeId: store.storeId }, work);
const causeOf = (promise: Promise<unknown>) => promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
const phone = () => `+62812950${String(++n).padStart(5, '0')}`;

async function order(store = A, over: Partial<typeof s.orders.$inferInsert> = {}) {
  const token = randomUUID();
  const [row] = await t.owner.db.insert(s.orders).values({
    storeId: store.storeId, buyerName: 'Rina', buyerPhone: phone(), source: 'web', estimatedTotal: 1000, trackingTokenHash: token, ...over,
  }).returning();
  return { ...row!, token };
}
const reload = async (id: string) => (await t.owner.db.select().from(s.orders).where(eq(s.orders.id, id)))[0]!;
const limit = (store: typeof A, hp: string) => t.app.db.transaction(async (tx) => (await tx.execute<{ r: string | null }>(sql`
  select batas_pesanan_nomor(${store.storeId}, ${hp}, 3, 2, 90, ${NOW.toISOString()}::timestamptz) as r`)).rows[0]!.r);
const lapse = async () => (await withContext(t.app.db, {}, (tx) => tx.execute<{ toko_id: string; kode: string; sebab: string }>(sql`
  select * from batalkan_pesanan_kedaluwarsa(${NOW.toISOString()}::timestamptz, interval '60 minutes', interval '24 hours')`))).rows;

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  A = await createStoreWithData(t.owner.db, 'aman-a', market.id);
  B = await createStoreWithData(t.owner.db, 'aman-b', market.id);
});
afterAll(async () => t?.drop());

describe('the number of a new order', () => {
  it('is not confirmed for a number the store does not know', async () => {
    expect((await order()).phoneConfirmedAt).toBeNull();
  });

  it('is confirmed from the start when the number finished an order at this store before, not at another store', async () => {
    const hp = phone();
    await order(A, { buyerPhone: hp, status: 'selesai', finalTotal: 1000, completedAt: new Date() });
    expect((await order(A, { buyerPhone: hp })).phoneConfirmedAt).not.toBeNull();
    expect((await order(B, { buyerPhone: hp })).phoneConfirmedAt).toBeNull();
  });

  it('is confirmed from the start for a signed-in buyer with that very number, not another number', async () => {
    const user = await createUser(t.owner.db, 'Rina');
    const [mine] = await t.owner.db.select().from(s.users).where(eq(s.users.id, user.id));
    expect((await order(A, { buyerPhone: mine!.phone, buyerUserId: user.id })).phoneConfirmedAt).not.toBeNull();
    expect((await order(A, { buyerUserId: user.id })).phoneConfirmedAt).toBeNull();
  });

  it('cannot be claimed by the insert itself', async () => {
    expect((await order(A, { phoneConfirmedAt: new Date() })).phoneConfirmedAt).toBeNull();
  });

  it('is confirmed by the buyer holding the link, once, and by nobody else', async () => {
    const o = await order();
    await expect(asBuyer(randomUUID(), (tx) => tx.execute(sql`select konfirmasi_nomor_pesanan(${o.id})`))).rejects.toThrow();
    expect(await causeOf(asOwner(A, (tx) => tx.update(s.orders).set({ phoneConfirmedAt: new Date() }).where(eq(s.orders.id, o.id))))).toMatch(/permission denied|cannot be changed/);
    await asBuyer(o.token, (tx) => tx.execute(sql`select konfirmasi_nomor_pesanan(${o.id})`));
    const first = (await reload(o.id)).phoneConfirmedAt;
    expect(first).not.toBeNull();
    await asBuyer(o.token, (tx) => tx.execute(sql`select konfirmasi_nomor_pesanan(${o.id})`));
    expect((await reload(o.id)).phoneConfirmedAt).toEqual(first);
    expect(await causeOf(asOwner(A, (tx) => tx.update(s.orders).set({ phoneConfirmedAt: null }).where(eq(s.orders.id, o.id))))).toMatch(/permission denied|cannot be changed/);
  });

  it('is not accepted by itself until it is confirmed', async () => {
    const o = await order(A, { paymentMethod: 'bayar_saat_ambil' });
    const accepted = await asBuyer(o.token, (tx) => tx.execute<{ r: boolean }>(sql`select terima_otomatis_pesanan(${o.id}) as r`));
    expect(accepted.rows[0]!.r).toBe(false);
  });
});

describe('orders that lapse', () => {
  it('cancels an unconfirmed new order after the wait, by the system, and says whom to tell', async () => {
    const old = await order(A, { createdAt: minutes(90) });
    const fresh = await order(A, { createdAt: minutes(10) });
    const confirmed = await order(A, { createdAt: minutes(90) });
    await t.owner.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.konfirmasi_nomor', '1', true)`);
      await tx.execute(sql`update pesanan set nomor_dikonfirmasi_pada = now() where id = ${confirmed.id}`);
    });
    const rows = await lapse();
    expect(rows.map((r) => r.kode)).toContain(old.code);
    expect(rows.map((r) => r.kode)).not.toContain(fresh.code);
    expect(rows.map((r) => r.kode)).not.toContain(confirmed.code);
    expect(await reload(old.id)).toMatchObject({ status: 'dibatalkan', cancelledBy: 'sistem' });
    expect(await reload(fresh.id)).toMatchObject({ status: 'baru' });
    const history = await t.owner.db.select().from(s.orderStatusHistory).where(eq(s.orderStatusHistory.orderId, old.id));
    expect(history.map((h) => h.status)).toContain('dibatalkan');
  });

  it('cancels an order waiting for a prepayment after a day, unless money or proof is there', async () => {
    const mk = (over: object = {}) => order(A, { paymentMethod: 'qris', status: 'menunggu_bayar', finalTotal: 5000, updatedAt: minutes(60 * 30), ...over });
    const idle = await mk();
    const paid = await mk();
    await t.owner.db.insert(s.payments).values({ storeId: A.storeId, orderId: paid.id, channel: 'transfer', status: 'lunas', amount: 5000 });
    const proofed = await mk();
    await t.owner.db.execute(sql`insert into bukti_bayar_pesanan (pesanan_id, toko_id, jenis, ukuran) values (${proofed.id}, ${A.storeId}, 'image/jpeg', 100)`);
    const recent = await mk({ updatedAt: minutes(60 * 3) });
    await lapse();
    expect((await reload(idle.id)).status).toBe('dibatalkan');
    expect((await reload(paid.id)).status).toBe('menunggu_bayar');
    expect((await reload(proofed.id)).status).toBe('menunggu_bayar');
    expect((await reload(recent.id)).status).toBe('menunggu_bayar');
  });

  it('does nothing the second time', async () => {
    expect(await lapse()).toEqual([]);
  });
});

describe('limits on a number', () => {
  it('stops at 3 open orders, counting only this store and only orders still open', async () => {
    const hp = phone();
    expect(await limit(A, hp)).toBeNull();
    for (let i = 0; i < 2; i++) await order(A, { buyerPhone: hp });
    await order(A, { buyerPhone: hp, status: 'selesai', finalTotal: 1000, completedAt: new Date() });
    await order(A, { buyerPhone: hp, status: 'dibatalkan' });
    expect(await limit(A, hp)).toBeNull();
    await order(A, { buyerPhone: hp });
    expect(await limit(A, hp)).toBe('terlalu_banyak_terbuka');
    expect(await limit(B, hp)).toBeNull();
  });

  it('refuses a blocked number at that store only, and the block is the store’s own to set and lift', async () => {
    const hp = phone();
    await asOwner(A, (tx) => tx.insert(s.blockedNumbers).values({ storeId: A.storeId, phone: hp, createdBy: A.owner.id }));
    expect(await limit(A, hp)).toBe('diblokir');
    expect(await limit(B, hp)).toBeNull();
    expect(await asOwner(B, (tx) => tx.select().from(s.blockedNumbers))).toEqual([]);
    expect(await causeOf(asOwner(B, (tx) => tx.insert(s.blockedNumbers).values({ storeId: A.storeId, phone: phone(), createdBy: B.owner.id })))).toMatch(/row-level security/);
    expect(await causeOf(asOwner(A, (tx) => tx.insert(s.blockedNumbers).values({ storeId: A.storeId, phone: phone(), createdBy: B.owner.id })))).toMatch(/row-level security/);
    await asOwner(A, (tx) => tx.delete(s.blockedNumbers).where(eq(s.blockedNumbers.phone, hp)));
    expect(await limit(A, hp)).toBeNull();
  });

  it('is owner-only to add or lift, even for the store\'s own staff (toko.blokir_nomor, sensitive at the API, a second door at the database)', async () => {
    const hp = phone();
    const staff = await createUser(t.owner.db, `Karyawan ${++n}`);
    await t.owner.db.insert(s.memberships).values({ userId: staff.id, storeId: A.storeId, role: 'karyawan' });
    expect(await causeOf(asStaff(staff.id, A, (tx) => tx.insert(s.blockedNumbers).values({ storeId: A.storeId, phone: hp, createdBy: staff.id })))).toMatch(/row-level security/);
    await asOwner(A, (tx) => tx.insert(s.blockedNumbers).values({ storeId: A.storeId, phone: hp, createdBy: A.owner.id }));
    expect(await asStaff(staff.id, A, (tx) => tx.select().from(s.blockedNumbers).where(eq(s.blockedNumbers.phone, hp)))).toHaveLength(1);
    // A DELETE a policy's USING excludes just matches nothing, no error: staff's attempt quietly deletes zero rows, and the block stays.
    await asStaff(staff.id, A, (tx) => tx.delete(s.blockedNumbers).where(eq(s.blockedNumbers.phone, hp)));
    expect(await asOwner(A, (tx) => tx.select().from(s.blockedNumbers).where(eq(s.blockedNumbers.phone, hp)))).toHaveLength(1);
    await asOwner(A, (tx) => tx.delete(s.blockedNumbers).where(eq(s.blockedNumbers.phone, hp)));
  });

  it('asks for a prepayment after two no-shows within 90 days', async () => {
    const hp = phone();
    const miss = (updatedAt: Date) => order(A, { buyerPhone: hp, status: 'dibatalkan', noShow: true, updatedAt });
    await miss(minutes(60 * 24 * 5));
    expect(await limit(A, hp)).toBeNull();
    await miss(minutes(60 * 24 * 100));
    expect(await limit(A, hp)).toBeNull();
    await miss(minutes(60 * 24 * 10));
    expect(await limit(A, hp)).toBe('wajib_bayar_di_muka');
  });

  it('marks a no-show only on a cancelled order', async () => {
    const o = await order(A);
    expect(await causeOf(asOwner(A, (tx) => tx.update(s.orders).set({ noShow: true }).where(eq(s.orders.id, o.id))))).toMatch(/pesanan_tidak_diambil/);
    expect(await causeOf(asOwner(A, (tx) => tx.update(s.orders).set({ noShow: true, status: 'dibatalkan', cancelledBy: 'pedagang' }).where(eq(s.orders.id, o.id))))).toBe('allowed');
  });
});
