/** Plan requests: the owner asks and uploads proof, an admin approves or refuses, and only an approval changes the plan. */
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apiSchema } from '@bakulanku/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDiskProofStorage, sniffProofType } from '../src/proof-storage';
import { contract } from '../src/routes/contract';
import { createSession } from '../src/session';
import { createHarness, type Harness } from './harness';
import { proveAdmin } from './proven-admin';

let h: Harness;
let bare: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: typeof A;
let adminCookie: string;
let dir: string;

const jpeg = (size = 2000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(size)]);
const png = (size = 2000) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(size)]);
const pdf = (size = 2000) => Buffer.concat([Buffer.from('%PDF-1.7\n'), randomBytes(size)]);
const body = (bytes: Buffer, contentType = 'image/jpeg') => ({ contentType, data: bytes.toString('base64') });
const M = (store: { storeId: string }) => `/v1/merchant/stores/${store.storeId}`;
const ask = (store = A, payload: object = { plan: 'pedagang', cycle: 'bulanan' }) => h.request('POST', `${M(store)}/billing/requests`, store.cookie, payload);
const upload = (id: string, payload: object, store = A) => h.request('POST', `${M(store)}/billing/requests/${id}/proof`, store.cookie, payload);
const submit = (id: string, store = A) => h.request('POST', `${M(store)}/billing/requests/${id}/submit`, store.cookie);
const withdraw = (id: string, store = A) => h.request('POST', `${M(store)}/billing/requests/${id}/cancel`, store.cookie);
const mine = (store = A) => h.request('GET', `${M(store)}/billing/requests`, store.cookie);
const queue = (query = '') => h.request('GET', `/v1/admin/plan-requests${query}`, adminCookie);
const approve = (id: string) => h.request('POST', `/v1/admin/plan-requests/${id}/approve`, adminCookie);
const refuse = (id: string, reason = 'Jumlah transfer kurang dari harga paket') => h.request('POST', `/v1/admin/plan-requests/${id}/refuse`, adminCookie, { reason });
const sub = async (store = A) => (await h.t.owner.db.select().from(h.s.subscriptions).where(eq(h.s.subscriptions.storeId, store.storeId)))[0]!;
const rows = async (store = A) => h.t.owner.db.select().from(h.s.planRequests).where(eq(h.s.planRequests.storeId, store.storeId));
const files = async () => (await readdir(dir, { recursive: true })).filter((f) => /\.(jpg|png|webp|pdf)$/.test(f));
const audits = (action: string) => h.t.owner.db.select().from(h.s.auditLogs).where(eq(h.s.auditLogs.action, action));

/** One request that has proof and is in review. */
async function inReview(store = A, payload: object = { plan: 'pedagang', cycle: 'bulanan' }) {
  const made = await ask(store, payload);
  expect(made.statusCode).toBe(201);
  const { id } = made.json();
  expect((await upload(id, body(jpeg()), store)).statusCode).toBe(201);
  expect((await submit(id, store)).statusCode).toBe(200);
  return id as string;
}
const clearOpen = async () => {
  await h.t.owner.db.update(h.s.planRequests).set({ status: 'dibatalkan' }).where(sql`status in ('menunggu_bukti','menunggu_review')`);
};

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'bk-bukti-'));
  h = await createHarness({ proofs: createDiskProofStorage(dir), routes: contract.map(({ rateLimit: _limit, ...route }) => route) });
  bare = await createHarness();
  A = await h.store('paket-a');
  B = await h.store('paket-b');
  const admin = (await h.t.owner.db.insert(h.s.users).values({ name: 'Admin', phone: '081200000999', isPlatformAdmin: true }).returning())[0]!;
  adminCookie = await proveAdmin(h.t, `__Host-bk_session=${(await createSession(h.t.app.db, admin.id, h.clock.now)).token}`, h.clock.now);
  await h.t.owner.db.update(h.s.platformBankAccount).set({ bankName: 'BCA', accountNumber: '5550123456', accountHolder: 'PT Contoh' });
  await h.t.owner.db.update(h.s.invoices).set({ status: 'batal' }).where(eq(h.s.invoices.status, 'belum_dibayar'));
});
beforeEach(async () => {
  if (!h) return;
  await clearOpen();
  await h.t.owner.db.delete(h.s.paymentProofs);
  for (const f of await files()) await rm(join(dir, f), { force: true });
});
afterAll(async () => { await h?.close(); await bare?.close(); await rm(dir, { recursive: true, force: true }); });

describe('sniffing the bytes', () => {
  it('knows JPEG, PNG, WebP and PDF by their first bytes, and nothing else', () => {
    expect(sniffProofType(jpeg())).toBe('image/jpeg');
    expect(sniffProofType(png())).toBe('image/png');
    expect(sniffProofType(pdf())).toBe('application/pdf');
    expect(sniffProofType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]))).toBe('image/webp');
    expect(sniffProofType(Buffer.from('<svg></svg>'))).toBeNull();
    expect(sniffProofType(Buffer.from('MZ....'))).toBeNull();
    expect(sniffProofType(Buffer.alloc(0))).toBeNull();
  });
});

describe('asking for a plan', () => {
  it('shows what can be chosen with the platform’s prices, and where to transfer only while a request is open', async () => {
    const before = await mine();
    expect(before.statusCode).toBe(200);
    expect(before.headers['cache-control']).toBe('no-store');
    expect(apiSchema.planRequestList.safeParse(before.json()).success).toBe(true);
    expect(before.json().items).toEqual([]);
    expect(before.json().payTo).toBeNull();
    expect(before.json().prices).toContainEqual({ plan: 'pedagang', cycle: 'bulanan', amount: 29000 });
    expect((await ask()).statusCode).toBe(201);
    expect((await mine()).json().payTo).toMatchObject({ bankName: 'BCA', accountNumber: '5550123456' });
    await clearOpen();
  });

  it('locks the price of the platform, not one that the owner sends', async () => {
    const res = await ask(A, { plan: 'juragan', cycle: 'bulanan', amount: 1 });
    expect(res.statusCode).toBe(400);
    const ok = await ask(A, { plan: 'juragan', cycle: 'bulanan' });
    expect(ok.statusCode).toBe(201);
    expect(ok.json()).toMatchObject({ plan: 'juragan', cycle: 'bulanan', amount: 59000, status: 'menunggu_bukti', proofCount: 0 });
    expect((await h.t.owner.db.update(h.s.planPrices).set({ price: 99000 }).where(sql`paket = 'juragan' and siklus = 'bulanan'`).returning()).length).toBe(1);
    expect((await rows()).find((r) => r.id === ok.json().id)!.amount).toBe(59000);
    await h.t.owner.db.update(h.s.planPrices).set({ price: 59000 }).where(sql`paket = 'juragan' and siklus = 'bulanan'`);
    await clearOpen();
  });

  it('refuses Pemula, a cycle without a price, a second open request, a sub-stall, staff and the public', async () => {
    expect((await ask(A, { plan: 'pemula', cycle: 'bulanan' })).statusCode).toBe(400);
    await h.t.owner.db.update(h.s.planPrices).set({ price: null }).where(sql`paket = 'pedagang' and siklus = 'tahunan'`);
    expect((await ask(A, { plan: 'pedagang', cycle: 'tahunan' })).json().error.code).toBe('harga_belum_tersedia');
    await h.t.owner.db.update(h.s.planPrices).set({ price: 290000 }).where(sql`paket = 'pedagang' and siklus = 'tahunan'`);
    expect((await ask()).statusCode).toBe(201);
    const second = await ask();
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('permohonan_terbuka');
    const staff = await h.member(A.storeId, 'karyawan', {});
    expect((await h.request('POST', `${M(A)}/billing/requests`, staff.cookie, { plan: 'pedagang', cycle: 'bulanan' })).statusCode).toBe(403);
    expect((await h.app.inject({ method: 'POST', url: `${M(A)}/billing/requests`, payload: { plan: 'pedagang', cycle: 'bulanan' } })).statusCode).toBe(401);
    await clearOpen();
  });

  it('does not change the plan, and the other store does not see it', async () => {
    const before = await sub();
    await inReview();
    expect(await sub()).toMatchObject({ plan: before.plan, cycle: before.cycle });
    expect((await mine(B)).json().items).toEqual([]);
    await clearOpen();
  });
});

describe('proof of payment', () => {
  it('is kept on disk by its bytes, for a photo or a PDF, and is private', async () => {
    const { id } = (await ask()).json();
    const bytes = pdf(4000);
    const res = await upload(id, body(bytes, 'application/pdf'));
    expect(res.statusCode).toBe(201);
    expect(res.json().proofCount).toBe(1);
    expect(await files()).toHaveLength(1);
    const got = await h.request('GET', `${M(A)}/billing/requests/${id}/proof/${res.json().proofId}`, A.cookie);
    expect(got.statusCode).toBe(200);
    expect(got.headers['content-type']).toBe('application/pdf');
    expect(String(got.headers['cache-control'])).toContain('no-store');
    expect(got.headers['x-content-type-options']).toBe('nosniff');
    expect(got.rawPayload.equals(bytes)).toBe(true);
    // The list tells the owner which files there are, and the address in it opens the same bytes.
    const listed = (await mine()).json().items.find((i: { id: string }) => i.id === id);
    expect(listed.proofs).toEqual([expect.objectContaining({ id: res.json().proofId, contentType: 'application/pdf', size: bytes.length })]);
    expect(apiSchema.planRequestList.safeParse((await mine()).json()).success).toBe(true);
    // Not another store, not the public.
    expect((await h.request('GET', `${M(B)}/billing/requests/${id}/proof/${res.json().proofId}`, B.cookie)).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'GET', url: `${M(A)}/billing/requests/${id}/proof/${res.json().proofId}` })).statusCode).toBe(401);
    await clearOpen();
  });

  it('refuses what is not what it says, what is too big, and a request that is not the store’s', async () => {
    const { id } = (await ask()).json();
    expect((await upload(id, body(png(), 'image/jpeg'))).json().error.code).toBe('bukti_tidak_valid');
    expect((await upload(id, body(Buffer.from('<script>alert(1)</script>'.repeat(10)), 'image/jpeg'))).json().error.code).toBe('bukti_tidak_valid');
    expect((await upload(id, { contentType: 'image/jpeg', data: '***not base64***'.repeat(10) })).statusCode).toBe(400);
    expect((await upload(id, { contentType: 'image/gif', data: jpeg().toString('base64') })).statusCode).toBe(400);
    expect((await upload(id, body(jpeg(5 * 1024 * 1024 - 3)))).json().error.code).toBe('bukti_terlalu_besar');
    expect((await upload(id, body(jpeg()), B)).json().error.code).toBe('permohonan_tidak_ada');
    expect(await files()).toHaveLength(0);
    await clearOpen();
  });

  it('allows five files, and no sixth; and none once the request is finished', async () => {
    const { id } = (await ask()).json();
    for (let i = 0; i < 5; i++) expect((await upload(id, i % 2 ? body(png(), 'image/png') : body(jpeg()))).statusCode).toBe(201);
    const sixth = await upload(id, body(jpeg()));
    expect(sixth.statusCode).toBe(409);
    expect(sixth.json().error.code).toBe('bukti_penuh');
    expect(await files()).toHaveLength(5);
    await withdraw(id);
    expect((await upload(id, body(jpeg()))).json().error.code).toBe('permohonan_sudah_selesai');
    expect(await files()).toHaveLength(5);
    await h.t.owner.db.delete(h.s.paymentProofs);
    for (const f of await files()) await rm(join(dir, f), { force: true });
  });

  it('answers 503 on a server with nowhere to keep it', async () => {
    const store = await bare.store('paket-bare');
    const made = await bare.request('POST', `${M(store)}/billing/requests`, store.cookie, { plan: 'pedagang', cycle: 'bulanan' });
    expect(made.statusCode).toBe(201);
    const res = await bare.request('POST', `${M(store)}/billing/requests/${made.json().id}/proof`, store.cookie, body(jpeg()));
    expect(res.statusCode).toBe(503);
  });
});

describe('sending and withdrawing', () => {
  it('needs proof before it goes to an admin, and sending twice changes nothing', async () => {
    const { id } = (await ask()).json();
    expect((await submit(id)).json().error.code).toBe('bukti_belum_ada');
    await upload(id, body(jpeg()));
    expect((await submit(id)).json()).toMatchObject({ status: 'menunggu_review', proofCount: 1 });
    expect((await submit(id)).json().status).toBe('menunggu_review');
    // Proof may still be added while it waits.
    expect((await upload(id, body(png(), 'image/png'))).statusCode).toBe(201);
    await withdraw(id);
    expect((await rows()).find((r) => r.id === id)!.status).toBe('dibatalkan');
    expect((await withdraw(id)).json().error.code).toBe('permohonan_sudah_selesai');
    expect((await submit(id)).json().error.code).toBe('permohonan_sudah_selesai');
    expect((await submit(id, B)).json().error.code).toBe('permohonan_tidak_ada');
    // A new one may be made now.
    expect((await ask()).statusCode).toBe(201);
    await clearOpen();
  });
});

describe('the admin queue', () => {
  it('lists what waits for a look first, with the count, and not what has no proof yet', async () => {
    await h.t.owner.db.update(h.s.planRequests).set({ status: 'dibatalkan' }).where(sql`status in ('menunggu_bukti','menunggu_review')`);
    const waiting = await inReview(A);
    await ask(B); // no proof yet: not in the queue
    const res = await queue();
    expect(res.statusCode).toBe(200);
    expect(apiSchema.adminPlanRequestList.safeParse(res.json()).success).toBe(true);
    expect(res.json().pending).toBe(1);
    expect(res.json().items[0]).toMatchObject({ id: waiting, status: 'menunggu_review', storeId: A.storeId, amount: 29000 });
    expect(res.json().items[0].proofs).toHaveLength(1);
    expect(res.json().items.some((i: { storeId: string; status: string }) => i.storeId === B.storeId && i.status === 'menunggu_bukti')).toBe(false);
    expect((await h.request('GET', '/v1/admin/plan-requests', A.cookie)).statusCode).toBe(403);
    expect((await queue('?status=ditolak')).json().items.every((i: { status: string }) => i.status === 'ditolak')).toBe(true);
    await clearOpen();
  });

  it('shows the proof to an admin, and not to an owner’s route of another store', async () => {
    const id = await inReview(A);
    const [file] = await h.t.owner.db.select().from(h.s.paymentProofs).where(eq(h.s.paymentProofs.requestId, id));
    const res = await h.request('GET', `/v1/admin/plan-requests/${id}/proof/${file!.id}`, adminCookie);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(String(res.headers['cache-control'])).toContain('no-store');
    expect((await h.request('GET', `/v1/admin/plan-requests/${id}/proof/${file!.id}`, B.cookie)).statusCode).toBe(403);
    await clearOpen();
  });
});

describe('approving', () => {
  it('writes a paid invoice, moves the plan and the period, audits, and tells the owner, all once', async () => {
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula', trialEndsAt: null, currentPeriodEndsAt: null }).where(eq(h.s.subscriptions.storeId, A.storeId));
    const id = await inReview(A, { plan: 'pedagang', cycle: 'bulanan' });
    h.sent.length = 0;
    const res = await approve(id);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id, status: 'disetujui', plan: 'pedagang' });
    const now = await sub();
    expect(now).toMatchObject({ plan: 'pedagang', cycle: 'bulanan', trialEndsAt: null });
    expect(now.currentPeriodEndsAt!.toISOString()).toBe('2027-01-' + String(h.clock.now.getUTCDate()).padStart(2, '0') + 'T' + h.clock.now.toISOString().slice(11));
    const [invoice] = await h.t.owner.db.select().from(h.s.invoices).where(eq(h.s.invoices.manualReference, `bukti:${id}`));
    expect(invoice).toMatchObject({ storeId: A.storeId, status: 'lunas', amount: 29000, plan: 'pedagang', cycle: 'bulanan' });
    expect((await rows()).find((r) => r.id === id)).toMatchObject({ status: 'disetujui', invoiceId: invoice!.id });
    expect((await audits('admin.permohonan_disetujui'))[0]).toMatchObject({ result: 'berhasil', storeId: A.storeId, objectId: id });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]!.text).toContain('Pedagang');
    expect(h.sent[0]!.to).toBe(A.owner.phone);
    // Doing it again changes nothing: not the period, not the invoices.
    const again = await approve(id);
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('permohonan_sudah_selesai');
    expect((await sub()).currentPeriodEndsAt!.getTime()).toBe(now.currentPeriodEndsAt!.getTime());
    expect(await h.t.owner.db.select().from(h.s.invoices).where(eq(h.s.invoices.manualReference, `bukti:${id}`))).toHaveLength(1);
    expect(h.sent).toHaveLength(1);
    expect((await audits('admin.permohonan_disetujui')).some((a) => a.result === 'ditolak')).toBe(true);
  });

  it('adds the new period after the one that is left, so an early payment loses no days', async () => {
    const end = (await sub()).currentPeriodEndsAt!;
    const id = await inReview(A, { plan: 'pedagang', cycle: 'tahunan' });
    expect((await approve(id)).statusCode).toBe(200);
    const after = (await sub()).currentPeriodEndsAt!;
    expect(after.getUTCFullYear()).toBe(end.getUTCFullYear() + 1);
    expect(await sub()).toMatchObject({ plan: 'pedagang', cycle: 'tahunan' });
  });

  it('cannot be done by an owner, staff or the public, nor before the owner sends it, nor for a request that is not there', async () => {
    const made = (await ask(B)).json().id as string;
    expect((await approve(made)).json().error.code).toBe('bukti_belum_dikirim');
    expect((await h.request('POST', `/v1/admin/plan-requests/${made}/approve`, B.cookie)).statusCode).toBe(403);
    expect((await h.app.inject({ method: 'POST', url: `/v1/admin/plan-requests/${made}/approve` })).statusCode).toBe(401);
    expect((await approve('00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
    expect(await sub(B)).toMatchObject({ plan: 'pemula' });
    await clearOpen();
  });

  it('is refused, and audited, when an unpaid invoice already holds the same period', async () => {
    const store = await h.store('paket-c');
    await h.t.owner.db.update(h.s.invoices).set({ status: 'batal' }).where(eq(h.s.invoices.storeId, store.storeId));
    await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'pemula', trialEndsAt: null, currentPeriodEndsAt: null }).where(eq(h.s.subscriptions.storeId, store.storeId));
    const today = h.clock.now.toISOString().slice(0, 10);
    await h.t.owner.db.insert(h.s.invoices).values({ storeId: store.storeId, plan: 'pedagang', cycle: 'bulanan', amount: 29000, periodStart: today, periodEnd: '2027-01-12', dueDate: today });
    const id = await inReview(store);
    const res = await approve(id);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('tagihan_sudah_ada');
    expect(await sub(store)).toMatchObject({ plan: 'pemula' });
    expect((await rows(store))[0]!.status).toBe('menunggu_review');
  });
});

describe('refusing', () => {
  it('needs a reason, leaves the plan alone, keeps the reason for the owner, audits, and tells the owner', async () => {
    const store = await h.store('paket-d');
    const id = await inReview(store);
    expect((await h.request('POST', `/v1/admin/plan-requests/${id}/refuse`, adminCookie, { reason: 'x' })).statusCode).toBe(400);
    expect((await h.request('POST', `/v1/admin/plan-requests/${id}/refuse`, adminCookie, {})).statusCode).toBe(400);
    h.sent.length = 0;
    const res = await refuse(id);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ditolak', refusalReason: 'Jumlah transfer kurang dari harga paket' });
    expect(await sub(store)).toMatchObject({ plan: 'pemula' });
    expect(await h.t.owner.db.select().from(h.s.invoices).where(eq(h.s.invoices.manualReference, `bukti:${id}`))).toHaveLength(0);
    expect((await audits('admin.permohonan_ditolak')).some((a) => a.objectId === id && a.result === 'berhasil' && a.reason === 'Jumlah transfer kurang dari harga paket')).toBe(true);
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]!.text).toContain('Jumlah transfer kurang dari harga paket');
    expect(h.sent[0]!.text).toContain('tidak berubah');
    expect((await mine(store)).json().items[0]).toMatchObject({ status: 'ditolak', refusalReason: 'Jumlah transfer kurang dari harga paket' });
    // Final: cannot be refused or approved afterwards, and the owner may ask again.
    expect((await refuse(id)).json().error.code).toBe('permohonan_sudah_selesai');
    expect((await approve(id)).json().error.code).toBe('permohonan_sudah_selesai');
    expect((await ask(store)).statusCode).toBe(201);
    expect((await h.request('POST', `/v1/admin/plan-requests/${id}/refuse`, B.cookie, { reason: 'Coba menolak' })).statusCode).toBe(403);
  });

  it('writes no phone number into the audit rows', async () => {
    const all = JSON.stringify(await h.t.owner.db.select().from(h.s.auditLogs).where(sql`aksi like 'admin.permohonan%' or aksi like 'langganan.%'`));
    expect(all).not.toContain(A.owner.phone);
  });
});

describe('at the same moment', () => {
  it('lets one of two simultaneous approvals win, and audits the other', async () => {
    const store = await h.store('paket-race1');
    const id = await inReview(store);
    const before = await h.t.owner.db.select().from(h.s.auditLogs).where(eq(h.s.auditLogs.objectId, id));
    const [x, y] = await Promise.all([approve(id), approve(id)]);
    expect([x.statusCode, y.statusCode].sort()).toEqual([200, 409]);
    expect(await h.t.owner.db.select().from(h.s.invoices).where(eq(h.s.invoices.manualReference, `bukti:${id}`))).toHaveLength(1);
    const after = await h.t.owner.db.select().from(h.s.auditLogs).where(eq(h.s.auditLogs.objectId, id));
    expect(after.length - before.length).toBe(2);
    expect(after.filter((a) => a.result === 'ditolak' && a.storeId === store.storeId)).toHaveLength(1);
  });

  it('lets one of an approval and a refusal win, never both', async () => {
    const store = await h.store('paket-race2');
    const id = await inReview(store);
    const [x, y] = await Promise.all([approve(id), refuse(id)]);
    expect([x.statusCode, y.statusCode].sort()).toEqual([200, 409]);
    const [row] = await h.t.owner.db.select().from(h.s.planRequests).where(eq(h.s.planRequests.id, id));
    const invoices = await h.t.owner.db.select().from(h.s.invoices).where(eq(h.s.invoices.manualReference, `bukti:${id}`));
    expect(invoices).toHaveLength(row!.status === 'disetujui' ? 1 : 0);
    expect((await sub(store)).plan).toBe(row!.status === 'disetujui' ? 'pedagang' : 'pemula');
  });

  it('answers 409, not 500, to two requests asked at once', async () => {
    const store = await h.store('paket-race3');
    const [x, y] = await Promise.all([ask(store), ask(store)]);
    expect([x.statusCode, y.statusCode].sort()).toEqual([201, 409]);
    expect(await rows(store)).toHaveLength(1);
  });

  it('is not open to a sub-stall, whose plan is the main stall’s', async () => {
    const [stall] = await h.t.owner.db.insert(h.s.stores).values({ slug: 'paket-sub', name: 'paket-sub', marketId: (await h.t.owner.db.select().from(h.s.markets))[0]!.id, goodsCategory: 'sayur_buah', phone: A.owner.phone, parentId: A.storeId }).returning();
    await h.t.owner.db.insert(h.s.memberships).values({ userId: A.owner.id, storeId: stall!.id, role: 'pemilik' });
    const sub1 = { ...A, storeId: stall!.id };
    // A sub-stall that is not awake is stopped by the guard; either way nothing is asked from it.
    expect(['lapak_tidur', 'langganan_di_lapak_utama']).toContain((await ask(sub1)).json().error.code);
    expect(await rows(sub1)).toEqual([]);
    expect((await mine(sub1)).json().error.code).toBe('langganan_di_lapak_utama');
  });

  it('keeps a WebP, and serves proof with the headers that make a file inert', async () => {
    const store = await h.store('paket-webp');
    const { id } = (await ask(store)).json();
    const bytes = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP'), randomBytes(500)]);
    const up = await upload(id, body(bytes, 'image/webp'), store);
    expect(up.statusCode).toBe(201);
    const got = await h.request('GET', `${M(store)}/billing/requests/${id}/proof/${up.json().proofId}`, store.cookie);
    expect(got.headers['content-security-policy']).toContain("default-src 'none'");
    expect(got.headers['content-disposition']).toBe('inline');
  });
});

describe('the contract', () => {
  it('keeps the routes in the list of the API', () => {
    for (const url of ['/v1/admin/plan-requests', '/v1/admin/plan-requests/:requestId/approve', '/v1/admin/plan-requests/:requestId/refuse']) {
      expect(contract.some((r) => r.url === url)).toBe(true);
    }
  });
});
