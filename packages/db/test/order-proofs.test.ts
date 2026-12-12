/** Migration 0033: proof that an order was paid up front. The buyer adds it by the secret link; the store accepts or refuses it. */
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
let staffA: string;
let orderId: string;
let tokenHash: string;
let otherToken: string;

type Tx = Parameters<Parameters<typeof withContext>[2]>[0];
const asBuyer = <T>(work: (tx: Tx) => Promise<T>, token = tokenHash) => withContext(t.app.db, { orderTokenHash: token }, work);
const asStaff = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: staffA, storeId: A.storeId }, work);
const asOwner = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: A.owner.id, storeId: A.storeId }, work);
const asB = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: B.owner.id, storeId: B.storeId }, work);
const causeOf = (promise: Promise<unknown>) => promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
const proof = (tx: Tx, over: Partial<typeof s.orderProofs.$inferInsert> = {}) =>
  tx.insert(s.orderProofs).values({ orderId, storeId: A.storeId, contentType: 'image/jpeg', size: 3000, ...over }).returning().then((r) => r[0]!);
const setOrder = (values: Partial<typeof s.orders.$inferInsert>) => t.owner.db.update(s.orders).set(values).where(eq(s.orders.id, orderId));

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  A = await createStoreWithData(t.owner.db, 'bukti-a', market.id);
  B = await createStoreWithData(t.owner.db, 'bukti-b', market.id);
  staffA = (await createUser(t.owner.db, 'Kasir A')).id;
  await t.owner.db.insert(s.memberships).values({ userId: staffA, storeId: A.storeId, role: 'karyawan' });
  tokenHash = randomUUID();
  otherToken = randomUUID();
  const [order] = await t.owner.db.insert(s.orders).values({
    storeId: A.storeId, buyerName: 'Rina', buyerPhone: '+6281234599001', source: 'web', estimatedTotal: 14000, finalTotal: 14000,
    trackingTokenHash: tokenHash, paymentMethod: 'qris', status: 'menunggu_bayar',
  }).returning();
  orderId = order!.id;
});
afterAll(async () => t?.drop());
const reset = async () => { await t.owner.db.delete(s.orderProofs); await setOrder({ status: 'menunggu_bayar' }); };

describe('adding proof', () => {
  it('is done by the buyer with the secret link of an order that waits for a prepayment', async () => {
    const row = await asBuyer((tx) => proof(tx));
    expect(row).toMatchObject({ status: 'menunggu', refusalReason: null, reviewedBy: null });
    await reset();
  });

  it('cannot carry its own verdict: whatever is sent, a new file waits', async () => {
    const row = await asBuyer((tx) => tx.insert(s.orderProofs).values({
      orderId, storeId: A.storeId, contentType: 'image/png', size: 10, status: 'diterima', reviewedBy: A.owner.id, reviewedAt: new Date(),
    }).returning().then((r) => r[0]!));
    expect(row.status).toBe('menunggu');
    expect(row.reviewedBy).toBeNull();
    await reset();
  });

  it('is refused for another link, no link, staff, another store, an order paid at pickup, and an order past the waiting', async () => {
    expect(await causeOf(asBuyer((tx) => proof(tx), otherToken))).toMatch(/row-level security/);
    expect(await causeOf(withContext(t.app.db, {}, (tx) => proof(tx)))).toMatch(/row-level security/);
    expect(await causeOf(asStaff((tx) => proof(tx)))).toMatch(/row-level security/);
    expect(await causeOf(asB((tx) => proof(tx)))).toMatch(/row-level security|foreign key/);
    await setOrder({ paymentMethod: 'bayar_saat_ambil' });
    expect(await causeOf(asBuyer((tx) => proof(tx)))).toMatch(/row-level security/);
    await setOrder({ paymentMethod: 'qris', status: 'disiapkan' });
    expect(await causeOf(asBuyer((tx) => proof(tx)))).toMatch(/row-level security/);
    await setOrder({ status: 'menunggu_bayar' });
  });

  it('is of a known kind and size, and at most 10 files per order', async () => {
    expect(await causeOf(asBuyer((tx) => proof(tx, { contentType: 'image/gif' })))).toMatch(/bukti_pesanan_jenis/);
    expect(await causeOf(asBuyer((tx) => proof(tx, { size: 5_242_881 })))).toMatch(/bukti_pesanan_ukuran/);
    for (let i = 0; i < 10; i++) await asBuyer((tx) => proof(tx));
    expect(await causeOf(asBuyer((tx) => proof(tx)))).toMatch(/too many proof files/);
    await reset();
  });
});

describe('who sees it', () => {
  it('is seen by the buyer of that order and the staff of the store, not by another link or store', async () => {
    await asBuyer((tx) => proof(tx));
    expect(await asBuyer((tx) => tx.select().from(s.orderProofs))).toHaveLength(1);
    expect(await asStaff((tx) => tx.select().from(s.orderProofs))).toHaveLength(1);
    expect(await asOwner((tx) => tx.select().from(s.orderProofs))).toHaveLength(1);
    expect(await asBuyer((tx) => tx.select().from(s.orderProofs), otherToken)).toEqual([]);
    expect(await asB((tx) => tx.select().from(s.orderProofs))).toEqual([]);
    expect(await withContext(t.app.db, {}, (tx) => tx.select().from(s.orderProofs))).toEqual([]);
    await reset();
  });
});

describe('the verdict', () => {
  const verdict = (tx: Tx, id: string, over: Partial<typeof s.orderProofs.$inferInsert>, by = staffA) =>
    tx.update(s.orderProofs).set({ reviewedBy: by, reviewedAt: new Date(), ...over }).where(eq(s.orderProofs.id, id)).returning();

  it('is given by the store: accepted, or refused with a reason, and then it is final', async () => {
    const one = await asBuyer((tx) => proof(tx));
    // The buyer cannot give a verdict: the row is not theirs to change.
    expect(await asBuyer((tx) => verdict(tx, one.id, { status: 'diterima' }))).toEqual([]);
    expect((await t.owner.db.select().from(s.orderProofs).where(eq(s.orderProofs.id, one.id)))[0]!.status).toBe('menunggu');
    expect(await causeOf(asStaff((tx) => verdict(tx, one.id, { status: 'ditolak' })))).toMatch(/bukti_pesanan_alasan/);
    expect((await asStaff((tx) => verdict(tx, one.id, { status: 'ditolak', refusalReason: 'Jumlah transfer kurang' }))).length).toBe(1);
    expect(await asStaff((tx) => verdict(tx, one.id, { status: 'diterima' }))).toEqual([]);
    expect((await t.owner.db.select().from(s.orderProofs).where(eq(s.orderProofs.id, one.id)))[0]).toMatchObject({ status: 'ditolak', refusalReason: 'Jumlah transfer kurang' });
    await reset();
  });

  it('is not given by another store, nor in the name of someone else, and the file itself never changes', async () => {
    const one = await asBuyer((tx) => proof(tx));
    expect(await asB((tx) => verdict(tx, one.id, { status: 'diterima' }, B.owner.id))).toEqual([]);
    expect(await causeOf(asStaff((tx) => verdict(tx, one.id, { status: 'diterima' }, A.owner.id)))).not.toBe('allowed');
    expect(await causeOf(asStaff((tx) => tx.update(s.orderProofs).set({ size: 1 }).where(eq(s.orderProofs.id, one.id))))).toMatch(/permission denied/);
    expect(await causeOf(asStaff((tx) => tx.delete(s.orderProofs).where(eq(s.orderProofs.id, one.id))))).toMatch(/permission denied/);
    await reset();
  });
});

describe('the store account for the buyer', () => {
  const account = (token: string) => asBuyer((tx) => tx.execute(sql`select * from rekening_toko_untuk_pesanan(${orderId})`).then((r) => r.rows), token);

  it('is shown to the buyer of an order that waits for a prepayment, and to nobody else', async () => {
    expect(await account(tokenHash)).toEqual([expect.objectContaining({ nomor_rekening: '1234567890' })]);
    expect(await account(otherToken)).toEqual([]);
    expect(await withContext(t.app.db, {}, (tx) => tx.execute(sql`select * from rekening_toko_untuk_pesanan(${orderId})`).then((r) => r.rows))).toEqual([]);
    await setOrder({ status: 'disiapkan' });
    expect(await account(tokenHash)).toEqual([]);
    await setOrder({ status: 'menunggu_bayar', paymentMethod: 'bayar_saat_ambil' });
    expect(await account(tokenHash)).toEqual([]);
    await setOrder({ paymentMethod: 'qris' });
  });

  it('adds the transfer as a way money is received', async () => {
    const [row] = await t.owner.db.insert(s.payments).values({ storeId: A.storeId, orderId, channel: 'transfer', amount: 14000 }).returning();
    expect(row!.channel).toBe('transfer');
    await t.owner.db.delete(s.payments).where(eq(s.payments.id, row!.id));
  });
});
