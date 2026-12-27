/** Plan prices, platform account, invoices and plan request schemas. */
import { z } from 'zod';
import { BANK_NAMES, BILLING_CYCLES, INVOICE_STATUSES, PAID_PLANS, PLAN_REQUEST_STATUSES, PROOF_MAX_BYTES, PROOF_MAX_FILES, PROOF_TYPES } from './constants';
import { rupiahSchema } from './money';
import { PLANS } from './plans';
import { id, date, dateTime } from './api-base';

/* ---------- plan prices, platform bank account and manual invoices (W-07d, stage 3b) ---------- */
/**
 * Prices are set by an admin per paid plan and cycle, and are the only source of an invoice's amount: the admin never types it.
 * `amount: null` means no price yet (such a cycle cannot be invoiced: 409 `harga_belum_diatur`); `0` means free (no invoice is
 * issued: the admin gives a period through a manual plan change). Sending `null` clears a price already set (for example to stop
 * invoicing a cycle); invoices already issued keep their amount. The public price page is static and does not follow these.
 */
export const planPrice = z.object({
  plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: z.int().min(0).max(100_000_000).nullable(), updatedAt: dateTime.nullable(),
});

/** What the landing and help pages may show: the admin's prices, nothing about who set them. `amount` null = not set yet, 0 = free. */
export const publicPlanPrices = z.object({
  items: z.array(z.object({ plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: z.int().min(0).max(100_000_000).nullable() })),
});

export const planPriceList = z.object({ items: z.array(planPrice).length(PAID_PLANS.length * BILLING_CYCLES.length) });

/** A ticket number and a reason are required, like every manual admin change; refusals are audited too. */
export const adminReason = {
  ticketNumber: z.string().trim().min(1).max(60),
  reason: z.string().trim().min(5).max(300),
};

export const planPriceChangeBody = z.strictObject({
  items: z.array(z.strictObject({ plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: z.int().min(0).max(100_000_000).nullable() }))
    .min(1).max(PAID_PLANS.length * BILLING_CYCLES.length),
  ...adminReason,
}).superRefine((body, ctx) => {
  const seen = new Set<string>();
  body.items.forEach((item, index) => {
    const key = `${item.plan}/${item.cycle}`;
    if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['items', index], message: 'Paket dan siklus yang sama tidak boleh dua kali.' });
    seen.add(key);
  });
});

/**
 * The platform's own account that stores transfer subscription fees to. Like the store's account, the number is never sent
 * back whole to the admin (last four digits) and is typed again to change. Only an admin changes it, with a ticket and a reason;
 * the change is audit-logged, refusals too. A store owner sees the whole account only through `merchantBilling.payTo`, and only
 * while that store has an unpaid invoice.
 */
export const platformBankAccount = z.object({
  configured: z.boolean(),
  bankName: z.enum(BANK_NAMES).nullable(),
  accountNumberMasked: z.string().regex(/^••••[0-9]{4}$/).nullable(),
  accountHolder: z.string().nullable(),
  updatedAt: dateTime.nullable(),
});

export const platformBankAccountBody = z.strictObject({
  bankName: z.enum(BANK_NAMES),
  accountNumber: z.string().regex(/^[0-9]{6,20}$/, 'Nomor rekening 6 sampai 20 angka, tanpa spasi atau tanda hubung'),
  accountHolder: z.string().trim().min(2).max(100),
  // The account is where subscription money is sent, so a session that was proven hours ago is not enough (decision PO 10 Dec 2026).
  totpCode: z.string().regex(/^\d{6}$/, 'Kode terdiri dari 6 angka').describe('Kode authenticator yang baru, dipakai satu kali'),
  ...adminReason,
});

/**
 * Issue an invoice for one store: plan, cycle and the start of the period. The amount is read from the price table, the end of
 * the period is worked out in the database (one month or twelve), and the due date is `dueDate` or the start of the period.
 * 404 `toko_tidak_terdaftar`; 409 `harga_belum_diatur` (no price for that plan and cycle); 409 `harga_gratis` (price 0: no
 * invoice, change the plan by hand instead); 409 `tagihan_sudah_ada` (a live invoice already starts that period).
 */
export const invoiceCreateBody = z.strictObject({
  plan: z.enum(PAID_PLANS),
  cycle: z.enum(BILLING_CYCLES),
  // A sane range, so that adding twelve months in the database cannot overflow; `dueDate` is not before the period starts.
  periodStart: date.refine((value) => value >= '2026-01-01' && value <= '2100-12-31', 'Tanggal mulai di luar batas yang wajar.'),
  dueDate: date.optional(),
  ...adminReason,
}).superRefine((body, ctx) => {
  if (body.dueDate !== undefined && body.dueDate < body.periodStart) {
    ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'Jatuh tempo tidak boleh sebelum periode mulai.' });
  }
});

/**
 * Mark paid or cancel. An unpaid invoice only: a paid or cancelled one is final (409 `tagihan_sudah_selesai`, nothing changes),
 * and 404 `tagihan_tidak_ditemukan` when it is not this store's. Marking paid sets the store's plan and cycle to the invoice's,
 * ends any trial and moves the end of the period forward by the invoice's cycle from the later of now and the old end. It needs
 * a note of how the money came in (`reference`, for example the transfer proof number), kept on the invoice.
 */
export const invoiceMarkPaidBody = z.strictObject({ reference: z.string().trim().min(1).max(100), ...adminReason });

export const invoiceCancelBody = z.strictObject(adminReason);

/**
 * What the owner sees on the subscription page: the plan, the invoices, and where to transfer. `payTo` is filled only while the
 * store has an unpaid invoice and the platform account is set; the owner reads it from nowhere else. Payment is a manual
 * transfer that an admin confirms: nothing is paid in the app.
 */
export const merchantInvoice = z.object({
  id, plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: rupiahSchema.min(1), status: z.enum(INVOICE_STATUSES),
  periodStart: date, periodEnd: date, dueDate: date, paidAt: dateTime.nullable(),
});

export const merchantBilling = z.object({
  plan: z.enum(PLANS), cycle: z.enum(BILLING_CYCLES), periodEndsAt: dateTime.nullable(),
  invoices: z.array(merchantInvoice).max(24),
  payTo: z.object({
    bankName: z.enum(BANK_NAMES), accountNumber: z.string().regex(/^[0-9]{6,20}$/), accountHolder: z.string(),
  }).nullable(),
});

/**
 * Plan requests (PO decision, 12 Des 2026). The owner picks a paid plan and a cycle; the price is the platform's, copied when the
 * request is made. After the transfer the owner uploads proof (a photo or a PDF, at most 5 MB, as base64 in JSON), and an admin
 * approves or refuses. Only an approval changes the plan. One request is open per store (409 `permohonan_terbuka`).
 */
export const planRequestCreateBody = z.strictObject({ plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES) });

export const planRequest = z.object({
  id, plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: rupiahSchema.min(1),
  status: z.enum(PLAN_REQUEST_STATUSES), createdAt: dateTime, reviewedAt: dateTime.nullable(),
  /** Why an admin refused it; only on a refused request. */
  refusalReason: z.string().nullable(),
  proofCount: z.number().int().min(0).max(PROOF_MAX_FILES),
});

/** The files of proof of a request: the owner opens them by address (never a public one). */
export const proofFile = z.object({ id, contentType: z.enum(PROOF_TYPES), size: z.number().int(), createdAt: dateTime });

export const planRequestListed = planRequest.extend({ proofs: z.array(proofFile).max(PROOF_MAX_FILES) });

export const planRequestList = z.object({
  /** What the owner may ask for: the prices that are set and not free. */
  prices: z.array(z.object({ plan: z.enum(PAID_PLANS), cycle: z.enum(BILLING_CYCLES), amount: rupiahSchema.min(1) })),
  items: z.array(planRequestListed).max(24),
  payTo: merchantBilling.shape.payTo,
});

export const proofBody = z.strictObject({
  contentType: z.enum(PROOF_TYPES),
  data: z.string().min(100).max(Math.ceil((PROOF_MAX_BYTES * 4) / 3) + 8).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Bukti tidak terbaca'),
});

export const proofSaved = z.object({ proofId: id, proofCount: z.number().int().min(1).max(PROOF_MAX_FILES) });

export const adminPlanRequest = planRequest.extend({
  storeId: id, storeName: z.string(), proofs: z.array(proofFile).max(PROOF_MAX_FILES),
});

export const adminPlanRequestList = z.object({ pending: z.number().int().min(0), items: z.array(adminPlanRequest).max(100) });

export const adminPlanRequestQuery = z.object({ status: z.enum(PLAN_REQUEST_STATUSES).optional() });

export const planRequestRefuseBody = z.strictObject({ reason: z.string().trim().min(5).max(300) });
