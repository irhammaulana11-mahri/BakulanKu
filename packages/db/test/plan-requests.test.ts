/** Migration 0032: a plan request, its proof, and the rules of who may move it. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: Awaited<ReturnType<typeof createStoreWithData>>;
let admin: string;
let staffA: string;

type Tx = Parameters<Parameters<typeof withContext>[2]>[0];
const asA = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: A.owner.id, storeId: A.storeId }, work);
const asB = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: B.owner.id, storeId: B.storeId }, work);
const asStaff = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: staffA, storeId: A.storeId }, work);
const asAdmin = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: admin }, work);
const causeOf = (promise: Promise<unknown>) => promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));

const ask = (tx: Tx, who = A, plan: 'pedagang' | 'juragan' = 'pedagang', cycle: 'bulanan' | 'tahunan' = 'bulanan') =>
  tx.insert(s.planRequests).values({ storeId: who.storeId, plan, cycle, requestedBy: who.owner.id }).returning().then((rows) => rows[0]!);
const proof = (tx: Tx, requestId: string, who = A, over: Partial<typeof s.paymentProofs.$inferInsert> = {}) =>
  tx.insert(s.paymentProofs).values({ requestId, storeId: who.storeId, contentType: 'image/jpeg', size: 2000, uploadedBy: who.owner.id, ...over }).returning().then((rows) => rows[0]!);
const reset = async () => {
  await t.owner.db.delete(s.paymentProofs);
  await t.owner.db.update(s.planRequests).set({ status: 'dibatalkan' }).where(sql`status in ('menunggu_bukti','menunggu_review')`).catch(() => undefined);
};

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  A = await createStoreWithData(t.owner.db, 'toko-a', market.id);
  B = await createStoreWithData(t.owner.db, 'toko-b', market.id);
  admin = (await createUser(t.owner.db, 'Admin', true)).id;
  staffA = (await createUser(t.owner.db, 'Kasir A')).id;
  await t.owner.db.insert(s.memberships).values({ userId: staffA, storeId: A.storeId, role: 'karyawan' });
});
afterAll(async () => t?.drop());

describe('asking for a plan', () => {
  it('is done by the owner, and the price is the one in the price table, not anything the owner typed', async () => {
    const request = await asA((tx) => ask(tx));
    expect(request).toMatchObject({ status: 'menunggu_bukti', plan: 'pedagang', cycle: 'bulanan', amount: 29000, storeId: A.storeId });
    await t.owner.db.update(s.planPrices).set({ price: 31000 }).where(sql`paket = 'pedagang' and siklus = 'bulanan'`);
    // The price of the request stays: a later change does not touch it.
    expect((await t.owner.db.select().from(s.planRequests).where(eq(s.planRequests.id, request.id)))[0]!.amount).toBe(29000);
    await t.owner.db.update(s.planPrices).set({ price: 29000 }).where(sql`paket = 'pedagang' and siklus = 'bulanan'`);
    await reset();
  });

  it('cannot carry its own price, status or reviewer: whatever is sent, the price is the table’s and the rest is refused', async () => {
    const own = await asA((tx) => tx.insert(s.planRequests).values({ storeId: A.storeId, plan: 'pedagang', cycle: 'bulanan', requestedBy: A.owner.id, amount: 1 }).returning());
    expect(own[0]!.amount).toBe(29000);
    await reset();
    for (const over of [{ status: 'disetujui' as const }, { reviewedBy: admin }, { refusalReason: 'x' }]) {
      expect(await causeOf(asA((tx) => tx.insert(s.planRequests).values({ storeId: A.storeId, plan: 'pedagang', cycle: 'bulanan', requestedBy: A.owner.id, ...over })))).toMatch(/row-level security|permohonan_/);
    }
  });

  it('is refused for a cycle without a price, a free plan, Pemula, and another person’s name', async () => {
    expect(await causeOf(asA((tx) => ask(tx, A, 'pedagang', 'tahunan')))).toMatch(/harga_belum_diatur/);
    await t.owner.db.update(s.planPrices).set({ price: 0 }).where(sql`paket = 'juragan' and siklus = 'bulanan'`);
    expect(await causeOf(asA((tx) => ask(tx, A, 'juragan', 'bulanan')))).toMatch(/harga_gratis/);
    await t.owner.db.update(s.planPrices).set({ price: 59000 }).where(sql`paket = 'juragan' and siklus = 'bulanan'`);
    expect(await causeOf(asA((tx) => tx.execute(sql`insert into permohonan_paket (toko_id, paket, siklus, diajukan_oleh) values (${A.storeId}, 'pemula', 'bulanan', ${A.owner.id})`)))).toMatch(/permohonan_paket_berbayar|harga/);
    expect(await causeOf(asA((tx) => tx.insert(s.planRequests).values({ storeId: A.storeId, plan: 'pedagang', cycle: 'bulanan', requestedBy: admin })))).toMatch(/row-level security/);
  });

  it('is only for the owner of that store: staff, another store and the public cannot', async () => {
    expect(await causeOf(asStaff((tx) => ask(tx)))).toMatch(/row-level security/);
    expect(await causeOf(asB((tx) => tx.insert(s.planRequests).values({ storeId: A.storeId, plan: 'pedagang', cycle: 'bulanan', requestedBy: B.owner.id })))).toMatch(/row-level security/);
    expect(await causeOf(withContext(t.app.db, {}, (tx) => tx.insert(s.planRequests).values({ storeId: A.storeId, plan: 'pedagang', cycle: 'bulanan', requestedBy: A.owner.id })))).toMatch(/row-level security/);
  });

  it('allows one open request per store', async () => {
    await asA((tx) => ask(tx));
    expect(await causeOf(asA((tx) => ask(tx, A, 'juragan')))).toMatch(/permohonan_terbuka/);
    await asB((tx) => ask(tx, B));
    await reset();
  });
});

describe('proof of payment', () => {
  it('is added by the owner to an open request, up to five files, and of a known kind and size', async () => {
    const request = await asA((tx) => ask(tx));
    for (let i = 0; i < 5; i++) await asA((tx) => proof(tx, request.id));
    expect(await causeOf(asA((tx) => proof(tx, request.id)))).toMatch(/too many files/);
    const other = await t.owner.db.select().from(s.paymentProofs);
    expect(other).toHaveLength(5);
    await reset();
    const next = await asA((tx) => ask(tx));
    expect(await causeOf(asA((tx) => proof(tx, next.id, A, { contentType: 'image/gif' })))).toMatch(/bukti_bayar_jenis/);
    expect(await causeOf(asA((tx) => proof(tx, next.id, A, { size: 5_242_881 })))).toMatch(/bukti_bayar_ukuran/);
    expect(await causeOf(asA((tx) => proof(tx, next.id, A, { size: 0 })))).toMatch(/bukti_bayar_ukuran/);
    await reset();
  });

  it('is not added to another store’s request, by staff, or to a request that is no longer open', async () => {
    const request = await asA((tx) => ask(tx));
    expect(await causeOf(asB((tx) => proof(tx, request.id, B)))).toMatch(/foreign key|row-level security/);
    expect(await causeOf(asStaff((tx) => proof(tx, request.id)))).toMatch(/row-level security/);
    await asA((tx) => tx.update(s.planRequests).set({ status: 'dibatalkan' }).where(eq(s.planRequests.id, request.id)));
    expect(await causeOf(asA((tx) => proof(tx, request.id)))).toMatch(/row-level security/);
  });

  it('is read by the owner and an admin, not by another store or staff, and can neither change nor go', async () => {
    const request = await asA((tx) => ask(tx));
    const file = await asA((tx) => proof(tx, request.id));
    expect(await asA((tx) => tx.select().from(s.paymentProofs))).toHaveLength(1);
    expect(await asAdmin((tx) => tx.select().from(s.paymentProofs))).toHaveLength(1);
    expect(await asB((tx) => tx.select().from(s.paymentProofs))).toEqual([]);
    expect(await asStaff((tx) => tx.select().from(s.paymentProofs))).toEqual([]);
    expect(await causeOf(asA((tx) => tx.update(s.paymentProofs).set({ size: 1 }).where(eq(s.paymentProofs.id, file.id))))).toMatch(/permission denied/);
    expect(await causeOf(asA((tx) => tx.delete(s.paymentProofs).where(eq(s.paymentProofs.id, file.id))))).toMatch(/permission denied/);
    await reset();
  });
});

describe('moving a request on', () => {
  it('goes to review only with proof, and the owner may withdraw it while it is open', async () => {
    const request = await asA((tx) => ask(tx));
    const toReview = (tx: Tx) => tx.update(s.planRequests).set({ status: 'menunggu_review' }).where(eq(s.planRequests.id, request.id));
    expect(await causeOf(asA(toReview))).toMatch(/proof of payment first/);
    await asA((tx) => proof(tx, request.id));
    await asA(toReview);
    expect((await asA((tx) => tx.select().from(s.planRequests).where(eq(s.planRequests.id, request.id))))[0]!.status).toBe('menunggu_review');
    await asA((tx) => tx.update(s.planRequests).set({ status: 'dibatalkan' }).where(eq(s.planRequests.id, request.id)));
    // Final: nobody moves it again (the row is no longer theirs to change, or the rule says no).
    const statusOf = async () => (await t.owner.db.select().from(s.planRequests).where(eq(s.planRequests.id, request.id)))[0]!.status;
    await causeOf(asA(toReview));
    await causeOf(asAdmin((tx) => tx.update(s.planRequests).set({ status: 'disetujui', reviewedBy: admin, reviewedAt: new Date() }).where(eq(s.planRequests.id, request.id))));
    expect(await statusOf()).toBe('dibatalkan');
  });

  it('is approved or refused by an admin only, and only once it is in review', async () => {
    const request = await asA((tx) => ask(tx));
    await asA((tx) => proof(tx, request.id));
    const refuse = (who: typeof asAdmin, reason = 'Jumlah transfer kurang') => who((tx) => tx.update(s.planRequests)
      .set({ status: 'ditolak', reviewedBy: admin, reviewedAt: new Date(), refusalReason: reason }).where(eq(s.planRequests.id, request.id)));
    // Not in review yet: the admin's policy does not see it.
    expect((await asAdmin((tx) => tx.update(s.planRequests).set({ status: 'ditolak', reviewedBy: admin, reviewedAt: new Date(), refusalReason: 'Jumlah transfer kurang' })
      .where(eq(s.planRequests.id, request.id)).returning())).length).toBe(0);
    await asA((tx) => tx.update(s.planRequests).set({ status: 'menunggu_review' }).where(eq(s.planRequests.id, request.id)));
    // The owner cannot approve or refuse their own request, nor can staff or another store.
    expect(await causeOf(asA((tx) => tx.update(s.planRequests).set({ status: 'disetujui' }).where(eq(s.planRequests.id, request.id))))).toMatch(/row-level security|violates|only an admin/);
    await causeOf(asA((tx) => tx.update(s.planRequests).set({ status: 'ditolak', reviewedBy: A.owner.id, reviewedAt: new Date(), refusalReason: 'Mau menolak sendiri' }).where(eq(s.planRequests.id, request.id))));
    await causeOf(asStaff((tx) => tx.update(s.planRequests).set({ status: 'ditolak' }).where(eq(s.planRequests.id, request.id))));
    expect((await t.owner.db.select().from(s.planRequests).where(eq(s.planRequests.id, request.id)))[0]!.status).toBe('menunggu_review');
    expect((await asB((tx) => tx.update(s.planRequests).set({ status: 'ditolak' }).where(eq(s.planRequests.id, request.id)).returning())).length).toBe(0);
    // A refusal needs a reason.
    expect(await causeOf(refuse(asAdmin, 'x'))).toMatch(/permohonan_alasan_tolak/);
    await refuse(asAdmin);
    const done = (await t.owner.db.select().from(s.planRequests).where(eq(s.planRequests.id, request.id)))[0]!;
    expect(done).toMatchObject({ status: 'ditolak', reviewedBy: admin, refusalReason: 'Jumlah transfer kurang' });
    await causeOf(refuse(asAdmin, 'Coba ubah lagi'));
    expect((await t.owner.db.select().from(s.planRequests).where(eq(s.planRequests.id, request.id)))[0]!.refusalReason).toBe('Jumlah transfer kurang');
  });

  it('is approved together with the paid invoice that it points to', async () => {
    const request = await asA((tx) => ask(tx));
    await asA((tx) => proof(tx, request.id));
    await asA((tx) => tx.update(s.planRequests).set({ status: 'menunggu_review' }).where(eq(s.planRequests.id, request.id)));
    // Approving without the invoice is refused: the two always go together.
    expect(await causeOf(asAdmin((tx) => tx.update(s.planRequests).set({ status: 'disetujui', reviewedBy: admin, reviewedAt: new Date() }).where(eq(s.planRequests.id, request.id))))).toMatch(/permohonan_tagihan/);
    await asAdmin(async (tx) => {
      const [invoice] = await tx.insert(s.invoices).values({
        storeId: A.storeId, plan: 'pedagang', cycle: 'bulanan', amount: request.amount, status: 'lunas', paidAt: new Date(),
        periodStart: '2026-12-12', periodEnd: '2027-01-12', dueDate: '2026-12-12', manualReference: `bukti:${request.id}`,
      }).returning();
      await tx.update(s.planRequests).set({ status: 'disetujui', reviewedBy: admin, reviewedAt: new Date(), invoiceId: invoice!.id }).where(eq(s.planRequests.id, request.id));
    });
    expect((await asA((tx) => tx.select().from(s.planRequests).where(eq(s.planRequests.id, request.id))))[0]!.status).toBe('disetujui');
  });

  it('is seen by its owner and an admin, not by another store or staff', async () => {
    await t.owner.db.update(s.planRequests).set({ status: 'dibatalkan' }).where(sql`status in ('menunggu_bukti','menunggu_review')`);
    const request = await asA((tx) => ask(tx));
    expect((await asA((tx) => tx.select().from(s.planRequests))).some((r) => r.id === request.id)).toBe(true);
    expect((await asAdmin((tx) => tx.select().from(s.planRequests))).some((r) => r.id === request.id)).toBe(true);
    expect((await asB((tx) => tx.select().from(s.planRequests))).some((r) => r.id === request.id)).toBe(false);
    expect(await asStaff((tx) => tx.select().from(s.planRequests))).toEqual([]);
    expect(await withContext(t.app.db, {}, (tx) => tx.select().from(s.planRequests))).toEqual([]);
  });
});

describe('where to transfer', () => {
  it('shows the platform account to the owner while a request is open, and not otherwise', async () => {
    await t.owner.db.update(s.platformBankAccount).set({ bankName: 'BRI', accountNumber: '1234567890', accountHolder: 'PT BakulanKu' });
    await t.owner.db.update(s.planRequests).set({ status: 'dibatalkan' }).where(sql`status in ('menunggu_bukti','menunggu_review')`);
    // The fixture store has an unpaid invoice, which also shows the account: put it aside so only the request is tested.
    await t.owner.db.update(s.invoices).set({ status: 'batal' }).where(eq(s.invoices.status, 'belum_dibayar'));
    const account = (who: typeof asA, storeId: string) => who((tx) => tx.execute(sql`select * from rekening_platform_untuk_toko(${storeId})`)).then((r) => r.rows);
    expect(await account(asA, A.storeId)).toEqual([]);
    await asA((tx) => ask(tx));
    expect(await account(asA, A.storeId)).toHaveLength(1);
    expect(await account(asB, A.storeId)).toEqual([]);
  });
});
