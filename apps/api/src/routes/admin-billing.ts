/**
 * W-07d stage 3b: prices, the platform's bank account and manual invoices, all by an admin.
 * Every change needs a ticket and a reason and runs in one transaction with its audit row. A refusal is audited too, so it is
 * returned (the transaction commits) instead of thrown. Nothing here takes a payment: an admin says a transfer came in (rule 16).
 * The amount of an invoice is read from `harga_paket` and copied onto the invoice, so a later price change does not touch it.
 * The rules of the database (migration 0014) stand behind these checks: an invoice only moves forward, and only an admin writes one.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema, BILLING_CYCLES, PAID_PLANS } from '@bakulanku/shared';
import { and, asc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { adminOf, asAdmin, type AdminDeps } from './admin-common';
import { NO_STORE, viewOf, type Outcome } from './admin-subscription';
import type { Handler } from './auth';
import { fail } from './errors';
import { matchingStep, type TotpGate } from '../totp';
import { lastFour } from './bank-account';

type StoreParams = { targetStoreId: string };
type InvoiceParams = StoreParams & { invoiceId: string };
type Refusal = { status: number; code: string; message: string };
type Why = { ticketNumber: string; reason: string };

const NO_PRICE: Refusal = { status: 409, code: 'harga_belum_diatur', message: 'Harga paket ini belum diatur. Atur harganya dulu di pengaturan harga.' };
const FREE: Refusal = { status: 409, code: 'harga_gratis', message: 'Harga paket ini gratis, jadi tidak ada tagihan. Beri masa berlaku lewat ubah paket.' };
const EXISTS: Refusal = { status: 409, code: 'tagihan_sudah_ada', message: 'Sudah ada tagihan untuk periode ini. Batalkan dulu bila ingin menerbitkan ulang.' };
const NO_INVOICE: Refusal = { status: 404, code: 'tagihan_tidak_ditemukan', message: 'Tagihan tidak ditemukan.' };
const FINAL: Refusal = { status: 409, code: 'tagihan_sudah_selesai', message: 'Tagihan ini sudah lunas atau dibatalkan, jadi tidak bisa diubah lagi.' };
const WRONG_CODE: Refusal = { status: 400, code: 'kode_salah', message: 'Kode salah atau sudah dipakai. Tunggu kode berikutnya di aplikasi authenticator.' };
const NO_CHANGE: Refusal = { status: 400, code: 'tidak_ada_perubahan', message: 'Tidak ada yang berubah dari pengaturan sekarang.' };

const iso = (date: Date | null) => date?.toISOString() ?? null;

const ORDER = [...PAID_PLANS.flatMap((plan) => BILLING_CYCLES.map((cycle) => `${plan}/${cycle}`))];

async function pricesOf(tx: Transaction, lock = false) {
  const query = tx.select().from(s.planPrices).orderBy(asc(s.planPrices.plan), asc(s.planPrices.cycle));
  const rows = lock ? await query.for('update') : await query;
  const items = rows.map((row) => ({
    plan: row.plan as (typeof PAID_PLANS)[number], cycle: row.cycle, amount: row.price, updatedAt: iso(row.price === null && !row.updatedBy ? null : row.updatedAt),
  }));
  return items.sort((a, b) => ORDER.indexOf(`${a.plan}/${a.cycle}`) - ORDER.indexOf(`${b.plan}/${b.cycle}`));
}

async function platformAccountOf(tx: Transaction, lock = false) {
  const query = tx.select().from(s.platformBankAccount).where(eq(s.platformBankAccount.id, 1));
  const [row] = lock ? await query.for('update') : await query;
  if (!row || row.bankName === null || row.accountNumber === null) {
    return { configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null, raw: row ?? null };
  }
  return {
    configured: true, bankName: row.bankName as (typeof apiSchema.platformBankAccount)['_output']['bankName'],
    accountNumberMasked: `••••${lastFour(row.accountNumber)}`, accountHolder: row.accountHolder, updatedAt: row.updatedAt.toISOString(), raw: row,
  };
}
const shown = ({ raw: _raw, ...view }: Awaited<ReturnType<typeof platformAccountOf>>) => view;

/**
 * A fresh authenticator code for one action: it must fit the admin's own key and has not been used before (the last used step
 * only moves forward, as at sign-in), so one code cannot confirm two changes.
 */
async function codeIsGood(tx: Transaction, totp: TotpGate, adminId: string, code: string, now: Date) {
  const [row] = await tx.select().from(s.adminTotp).where(eq(s.adminTotp.userId, adminId));
  if (!row) return false;
  const step = matchingStep(totp.open(row.sealedKey), code, now);
  if (step === null) return false;
  const taken = await tx.update(s.adminTotp).set({ lastStep: step })
    .where(and(eq(s.adminTotp.userId, adminId), or(isNull(s.adminTotp.lastStep), lt(s.adminTotp.lastStep, step))))
    .returning({ userId: s.adminTotp.userId });
  return taken.length > 0;
}

export function adminBillingHandlers(deps: AdminDeps & { now: () => Date; totp?: TotpGate }): Record<string, Handler> {
  const answer = async <T>(request: Parameters<Handler>[0], reply: Parameters<Handler>[1], status: number,
    work: (tx: Transaction, adminId: string) => Promise<Outcome<T>>) => {
    const outcome = await asAdmin(deps, request, reply, work);
    if (reply.sent) return reply;
    if ('refused' in outcome) return fail(reply, outcome.refused.status, outcome.refused.code, outcome.refused.message);
    return reply.status(status).send(outcome.ok);
  };
  const auditOf = (tx: Transaction, adminId: string, action: string, category: 'tagihan' | 'pengaturan', why: Why, storeId: string | null, object: { type: string; id?: string | undefined }) =>
    (result: 'berhasil' | 'ditolak', detail?: object) => tx.insert(s.auditLogs).values({
      actorUserId: adminId, actorRole: 'admin_platform', action, category, result, storeId,
      objectType: object.type, objectId: object.id, reason: why.reason, ticketNumber: why.ticketNumber, detail,
    });

  return {
    'GET /v1/admin/platform/prices': (request, reply) => answer(request, reply, 200, async (tx) => ({ ok: { items: await pricesOf(tx) } })),

    'PUT /v1/admin/platform/prices': (request, reply) => answer(request, reply, 200, async (tx, adminId): Promise<Outcome<unknown>> => {
      const body = request.body as z.infer<typeof apiSchema.planPriceChangeBody>;
      const audit = auditOf(tx, adminId, 'platform.harga_diubah', 'pengaturan', body, null, { type: 'harga_paket' });
      // Locked in a fixed order (plan, cycle), so two admins changing prices at once cannot wait on each other in a circle.
      const before = await pricesOf(tx, true);
      const changes = body.items.filter((item) => before.find((row) => row.plan === item.plan && row.cycle === item.cycle)?.amount !== item.amount);
      if (changes.length === 0) {
        await audit('ditolak', { before });
        return { refused: NO_CHANGE };
      }
      for (const item of changes) {
        await tx.update(s.planPrices).set({ price: item.amount, updatedAt: deps.now(), updatedBy: adminId })
          .where(and(eq(s.planPrices.plan, item.plan), eq(s.planPrices.cycle, item.cycle)));
      }
      const after = await pricesOf(tx);
      await audit('berhasil', {
        changed: changes.map((item) => ({ plan: item.plan, cycle: item.cycle, before: before.find((r) => r.plan === item.plan && r.cycle === item.cycle)?.amount ?? null, after: item.amount })),
      });
      return { ok: { items: after } };
    }),

    'GET /v1/admin/platform/bank-account': (request, reply) => answer(request, reply, 200, async (tx) => ({ ok: shown(await platformAccountOf(tx)) })),

    'PUT /v1/admin/platform/bank-account': async (request, reply) => {
      const { totp } = deps;
      if (!totp) return fail(reply, 503, 'totp_tidak_tersedia', 'Pemeriksaan kode authenticator belum aktif di server ini.');
      const adminUser = adminOf(request);
      // Counted before it is checked, with the same limit as signing in: a stolen session cannot guess codes here.
      if (!(await totp.allow(adminUser))) return fail(reply, 429, 'terlalu_sering', 'Terlalu banyak kode salah. Coba lagi 15 menit lagi.');
      let confirmed = false;
      const result = await answer(request, reply, 200, async (tx, adminId): Promise<Outcome<unknown>> => {
      const body = request.body as z.infer<typeof apiSchema.platformBankAccountBody>;
      const audit = auditOf(tx, adminId, 'platform.rekening_diubah', 'pengaturan', body, null, { type: 'rekening_platform', id: '1' });
      if (!(await codeIsGood(tx, totp, adminId, body.totpCode, deps.now()))) {
        await audit('ditolak', { why: 'kode_salah' });
        return { refused: WRONG_CODE };
      }
      confirmed = true;
      const before = await platformAccountOf(tx, true);
      await tx.update(s.platformBankAccount).set({
        bankName: body.bankName, accountNumber: body.accountNumber, accountHolder: body.accountHolder, updatedAt: deps.now(), updatedBy: adminId,
      }).where(eq(s.platformBankAccount.id, 1));
      const after = await platformAccountOf(tx);
      // Never the whole number in the audit trail: the bank, the last four digits and the holder's name only.
      await audit('berhasil', {
        firstTime: !before.configured, bankBefore: before.bankName, bankAfter: after.bankName,
        lastFourBefore: before.raw?.accountNumber ? lastFour(before.raw.accountNumber) : null, lastFourAfter: lastFour(body.accountNumber),
        holderChanged: before.accountHolder !== after.accountHolder,
      });
      return { ok: shown(after) };
      });
      if (confirmed) await totp.passed(adminUser);
      return result;
    },

    'POST /v1/admin/stores/:targetStoreId/invoices': (request, reply) => answer(request, reply, 201, async (tx, adminId): Promise<Outcome<unknown>> => {
      const { targetStoreId } = request.params as StoreParams;
      const body = request.body as z.infer<typeof apiSchema.invoiceCreateBody>;
      const audit = (known: boolean) => auditOf(tx, adminId, 'admin.tagihan_dibuat', 'tagihan', body, known ? targetStoreId : null, { type: 'toko', id: targetStoreId });
      const [store] = await tx.select({ id: s.subscriptions.storeId }).from(s.subscriptions).where(eq(s.subscriptions.storeId, targetStoreId));
      if (!store) {
        await audit(false)('ditolak');
        return { refused: NO_STORE };
      }
      const request_ = { plan: body.plan, cycle: body.cycle, periodStart: body.periodStart };
      // Shared lock on the price: it cannot change between reading it and writing the invoice.
      const [price] = await tx.select().from(s.planPrices)
        .where(and(eq(s.planPrices.plan, body.plan), eq(s.planPrices.cycle, body.cycle))).for('share');
      if (!price || price.price === null) {
        await audit(true)('ditolak', { ...request_, why: 'harga_belum_diatur' });
        return { refused: NO_PRICE };
      }
      if (price.price === 0) {
        await audit(true)('ditolak', { ...request_, why: 'harga_gratis' });
        return { refused: FREE };
      }
      const [created] = await tx.insert(s.invoices).values({
        storeId: targetStoreId, plan: body.plan, cycle: body.cycle, amount: price.price,
        periodStart: body.periodStart,
        periodEnd: sql`tambah_periode_tanggal(${body.periodStart}::date, ${body.cycle}::siklus_tagihan)`,
        dueDate: body.dueDate ?? body.periodStart,
      }).onConflictDoNothing({ target: [s.invoices.storeId, s.invoices.periodStart], where: sql`status <> 'batal'` }).returning();
      if (!created) {
        await audit(true)('ditolak', { ...request_, why: 'tagihan_sudah_ada' });
        return { refused: EXISTS };
      }
      await audit(true)('berhasil', { invoiceId: created.id, ...request_, amount: created.amount, periodEnd: created.periodEnd, dueDate: created.dueDate });
      const [sub] = await tx.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, targetStoreId));
      return { ok: await viewOf(tx, sub!, deps.now()) };
    }),

    'POST /v1/admin/stores/:targetStoreId/invoices/:invoiceId/mark-paid': (request, reply) => answer(request, reply, 200, async (tx, adminId): Promise<Outcome<unknown>> => {
      const { targetStoreId, invoiceId } = request.params as InvoiceParams;
      const body = request.body as z.infer<typeof apiSchema.invoiceMarkPaidBody>;
      const audit = (known: boolean) => auditOf(tx, adminId, 'admin.tagihan_lunas', 'tagihan', body, known ? targetStoreId : null, { type: 'tagihan', id: invoiceId });
      // Lock order, the same as a manual plan change: the subscription first, then the invoice.
      const [current] = await tx.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, targetStoreId)).for('update');
      if (!current) {
        await audit(false)('ditolak');
        return { refused: NO_STORE };
      }
      const [invoice] = await tx.select().from(s.invoices).where(and(eq(s.invoices.id, invoiceId), eq(s.invoices.storeId, targetStoreId))).for('update');
      if (!invoice) {
        await audit(true)('ditolak', { why: 'tagihan_tidak_ditemukan' });
        return { refused: NO_INVOICE };
      }
      if (invoice.status !== 'belum_dibayar') {
        await audit(true)('ditolak', { invoiceId, status: invoice.status, why: 'tagihan_sudah_selesai' });
        return { refused: FINAL };
      }
      const now = deps.now();
      await tx.update(s.invoices).set({ status: 'lunas', paidAt: now, manualReference: body.reference }).where(eq(s.invoices.id, invoiceId));
      // The calendar sum is the database's (tambah_periode): from the later of now and the old end of the period.
      const [updated] = await tx.update(s.subscriptions).set({
        plan: invoice.plan, cycle: invoice.cycle, trialEndsAt: null,
        currentPeriodEndsAt: sql`tambah_periode(greatest(${now.toISOString()}::timestamptz, coalesce(${s.subscriptions.currentPeriodEndsAt}, ${now.toISOString()}::timestamptz)), ${invoice.cycle}::siklus_tagihan)`,
      }).where(eq(s.subscriptions.storeId, targetStoreId)).returning();
      await audit(true)('berhasil', {
        invoiceId, amount: invoice.amount, reference: body.reference,
        before: { plan: current.plan, cycle: current.cycle, trialEndsAt: iso(current.trialEndsAt), periodEndsAt: iso(current.currentPeriodEndsAt) },
        after: { plan: updated!.plan, cycle: updated!.cycle, trialEndsAt: iso(updated!.trialEndsAt), periodEndsAt: iso(updated!.currentPeriodEndsAt) },
      });
      return { ok: await viewOf(tx, updated!, now) };
    }),

    'POST /v1/admin/stores/:targetStoreId/invoices/:invoiceId/cancel': (request, reply) => answer(request, reply, 200, async (tx, adminId): Promise<Outcome<unknown>> => {
      const { targetStoreId, invoiceId } = request.params as InvoiceParams;
      const body = request.body as z.infer<typeof apiSchema.invoiceCancelBody>;
      const audit = (known: boolean) => auditOf(tx, adminId, 'admin.tagihan_batal', 'tagihan', body, known ? targetStoreId : null, { type: 'tagihan', id: invoiceId });
      // Cancelling does not touch the subscription, so there is no second lock and no circle with marking paid.
      const [sub] = await tx.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, targetStoreId));
      if (!sub) {
        await audit(false)('ditolak');
        return { refused: NO_STORE };
      }
      const [invoice] = await tx.select().from(s.invoices).where(and(eq(s.invoices.id, invoiceId), eq(s.invoices.storeId, targetStoreId))).for('update');
      if (!invoice) {
        await audit(true)('ditolak', { why: 'tagihan_tidak_ditemukan' });
        return { refused: NO_INVOICE };
      }
      if (invoice.status !== 'belum_dibayar') {
        await audit(true)('ditolak', { invoiceId, status: invoice.status, why: 'tagihan_sudah_selesai' });
        return { refused: FINAL };
      }
      await tx.update(s.invoices).set({ status: 'batal' }).where(eq(s.invoices.id, invoiceId));
      await audit(true)('berhasil', { invoiceId, amount: invoice.amount, periodStart: invoice.periodStart });
      // Read again: a manual plan change may have finished while this waited for the invoice.
      const [latest] = await tx.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, targetStoreId));
      return { ok: await viewOf(tx, latest ?? sub, deps.now()) };
    }),
  };
}
