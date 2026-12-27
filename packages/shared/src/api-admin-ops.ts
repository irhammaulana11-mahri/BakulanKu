/** Platform admin schemas: summary, backups, support access, subscriptions and store approval. */
import { z } from 'zod';
import { BILLING_CYCLES, INVOICE_STATUSES, SUPPORT_ACCESS_MAX_HOURS } from './constants';
import { rupiahSchema } from './money';
import { ORDER_STATUSES } from './order-status';
import { PLANS } from './plans';
import { slugSchema } from './slug';
import { id, date, dateTime } from './api-base';

/* ---------- admin: summary (W-07c). Counts only; no money of any store, no order counts (see the note). ---------- */
/**
 * Numbers for the admin's first page. "Hari ini" is the day in WIB (Asia/Jakarta) at `generatedAt`.
 * Left out on purpose: orders (row-level security lets an admin read a store's orders only through `akses_support`,
 * so a platform-wide count needs a database change that the Product Owner has not approved) and anything about money.
 */
export const count = z.int().min(0);

/* ---------- admin: database backups (the menu shows history and can ask for one more; the dump never leaves through the app) ---------- */
export const backupVerification = z.object({
  status: z.enum(['diminta', 'berjalan', 'lolos', 'gagal']),
  checkedAt: dateTime.nullable(),
  note: z.string().nullable(),
});

export const databaseBackup = z.object({
  id, kind: z.enum(['harian', 'manual', 'sebelum_migrasi']), status: z.enum(['diminta', 'berjalan', 'berhasil', 'gagal']),
  requestedAt: dateTime, startedAt: dateTime.nullable(), finishedAt: dateTime.nullable(),
  sizeBytes: z.int().min(0).nullable(), fileName: z.string().nullable(), error: z.string().nullable(),
  /** True once the rotation deleted the file: the row stays as history and cannot be verified. */
  fileRemoved: z.boolean(),
  /** The newest verification of this backup, or null when none was asked for. */
  verification: backupVerification.nullable(),
});

export const databaseBackupList = z.object({
  items: z.array(databaseBackup).max(60),
  /** Finish time of the newest good backup, or null when there has never been one. */
  lastSuccessAt: dateTime.nullable(),
  /** True when there is no good backup in the last 36 hours (the daily one is missing). */
  stale: z.boolean(),
  summary: z.object({
    scheduleEnabled: z.boolean(),
    /** The next time the schedule starts a backup (WIB hours from the settings), or null when the schedule is off. */
    nextRunAt: dateTime.nullable(),
    /** Total size of the backups whose file is still on the server. */
    storedBytes: z.int().min(0),
    diskFreeBytes: z.int().min(0).nullable(),
    databaseSizeBytes: z.int().min(0).nullable(),
    schedulerSeenAt: dateTime.nullable(),
    /** False when the server's scheduler has not reported in for 5 minutes: scheduled backups are not being made. */
    schedulerAlive: z.boolean(),
  }),
});

export const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Jam harus berbentuk JJ:MM, misalnya 01:30.');

export const backupSettingsFields = {
  enabled: z.boolean(),
  /** Hours of the day in WIB (Asia/Jakarta), from 1 to 6, each different. */
  times: z.array(timeOfDay).min(1, 'Isi minimal satu jam.').max(6, 'Paling banyak 6 jam.'),
  keepAllDays: z.int().min(1).max(30),
  keepDailyDays: z.int().min(3).max(90),
  keepWeeklyDays: z.int().min(14).max(365),
  keepLatest: z.int().min(2).max(20),
};

export const backupSettings = z.object({ ...backupSettingsFields, changedAt: dateTime.nullable() });

export const backupSettingsBody = z.strictObject(backupSettingsFields).superRefine((value, ctx) => {
  if (new Set(value.times).size !== value.times.length) ctx.addIssue({ code: 'custom', path: ['times'], message: 'Jam tidak boleh sama.' });
  if (value.keepDailyDays <= value.keepAllDays) {
    ctx.addIssue({ code: 'custom', path: ['keepDailyDays'], message: 'Batas simpan satu per hari harus lebih lama dari batas simpan semua.' });
  }
  if (value.keepWeeklyDays <= value.keepDailyDays) {
    ctx.addIssue({ code: 'custom', path: ['keepWeeklyDays'], message: 'Batas simpan satu per minggu harus lebih lama dari batas satu per hari.' });
  }
});

export const adminSummary = z.object({
  generatedAt: dateTime,
  timezone: z.literal('Asia/Jakarta'),
  stores: z.object({
    total: count, active: count, inactive: count,
    byPlan: z.object({ pemula: count, pedagang: count, juragan: count }),
    trialsEndingIn7Days: count.describe('Toko dengan masa coba yang masih berjalan dan berakhir dalam 7 x 24 jam sejak generatedAt; yang sudah berakhir tidak dihitung'),
  }),
  registrations: z.object({
    waiting: count.describe('Menunggu pemeriksaan admin'),
    waitingForCode: count.describe('Belum mengisi kode WhatsApp'),
    oldestWaitingAt: dateTime.nullable().describe('Waktu dibuat pendaftaran tertua yang berstatus menunggu pemeriksaan; kosong bila tidak ada'),
    decidedToday: z.object({ approved: count, rejected: count }).describe('Diputuskan admin hari ini (WIB), menurut waktu keputusan'),
    receivedToday: count.describe('Pendaftaran yang dibuat hari ini (WIB), apa pun statusnya, termasuk yang belum mengisi kode'),
  }),
  users: z.object({ total: count }),
  audit: z.object({ refusedToday: count.describe('Percobaan yang ditolak dan tercatat hari ini') }),
  /** What the worker last saw of the WhatsApp gateway; null where this server does not keep it. Counts only, never a number or a text. */
  whatsapp: z.object({
    state: z.enum(['ok', 'terputus', 'belum_ada']).describe('terputus: percobaan kirim terakhir gagal karena gateway; belum_ada: belum ada kabar dalam 24 jam'),
    since: dateTime.nullable().describe('Sejak kapan keadaan ini'),
    sentToday: count, failedToday: count,
  }).nullable(),
  dailyActivity: z.array(z.object({
    date,
    transactions: count,
    activeStores: count,
  })).describe('Aktivitas 7 hari terakhir (WIB): jumlah transaksi dan toko aktif bertransaksi, tanpa nominal uang'),
});

/** The last messages the gateway did not take, newest first. When, what kind, which store, and a code for why; never a number or a text. */
export const adminWaFailures = z.object({
  items: z.array(z.object({
    at: dateTime, kind: z.string().nullable(), storeName: z.string().nullable(), reason: z.string(),
  })),
});

/* ---------- admin: support access to one store (rule 5) and today's order counts under it ---------- */
/**
 * Opening an access is audit-logged (category `akses_support`), refused attempts too. It lasts at most 8 hours (database check).
 * Opening one while another still lasts is allowed and adds a row (rows are never changed); `GET` shows the one that lasts longest.
 * An unknown store answers 404 `toko_tidak_terdaftar`, and nothing is written to the audit log with that store id.
 */
export const supportAccessBody = z.strictObject({
  ticketNumber: z.string().trim().min(1).max(60),
  reason: z.string().trim().min(5).max(300),
  hours: z.int().min(1).max(SUPPORT_ACCESS_MAX_HOURS),
});

export const supportAccess = z.object({
  id, storeId: id, ticketNumber: z.string(), reason: z.string(), createdAt: dateTime, expiresAt: dateTime,
});

export const supportAccessState = z.object({ active: supportAccess.nullable().describe('Akses milik admin ini yang belum berakhir, yang paling lama berlaku') });

/**
 * Counts of the orders created today in the store's own time zone, per status. Only counts: no buyer, no item and no amount.
 * Answers 403 `akses_support_diperlukan` unless the admin has an access to this store that has not ended.
 * Each read is audit-logged (`akses_support`, `berhasil`), and so is each refusal (`ditolak`), as rule 4 asks.
 */
/**
 * Plan and billing of one store, for the admin (W-07d, stage 1). Billing is between the store and the platform, so an admin
 * reads it without a support grant (RLS). `plan` is the plan being paid for; `effectivePlan` is what `canUse()` really applies
 * now (a running trial lifts Pemula to Pedagang). Invoices are read only here: the newest 24, by period.
 */
export const adminInvoice = z.object({
  id, plan: z.enum(PLANS), amount: rupiahSchema.min(1), status: z.enum(INVOICE_STATUSES),
  periodStart: date, periodEnd: date, dueDate: date, paidAt: dateTime.nullable(),
  // Stage 3b: the cycle the invoice is for and how the money came in. Absent until the handler of stage 3b fills them.
  cycle: z.enum(BILLING_CYCLES).optional(), reference: z.string().nullable().optional(),
});

export const adminSubscription = z.object({
  storeId: id, plan: z.enum(PLANS), cycle: z.enum(BILLING_CYCLES),
  trialEndsAt: dateTime.nullable(), periodEndsAt: dateTime.nullable(),
  effectivePlan: z.enum(PLANS),
  invoices: z.array(adminInvoice).max(24),
});

/**
 * A manual change by an admin. A reason and a ticket number are required, like support access. Fields left out stay as they
 * are; `null` clears a date. Nothing else about a store can be changed through this body. The handler answers 404
 * `toko_tidak_terdaftar` for an unknown store and 400 `tidak_ada_perubahan` when nothing would change; refusals are audited.
 */
export const subscriptionChangeBody = z.strictObject({
  plan: z.enum(PLANS),
  cycle: z.enum(BILLING_CYCLES).optional(),
  trialEndsAt: dateTime.nullable().optional(),
  periodEndsAt: dateTime.nullable().optional(),
  ticketNumber: z.string().trim().min(1).max(60),
  reason: z.string().trim().min(5).max(300),
}).superRefine((body, ctx) => {
  // A trial only lifts Pemula (`effectivePlan`), and Pemula is free, so it has no paid period. A date in the past is fine:
  // it is how an admin ends a trial or a period now.
  if (body.plan !== 'pemula' && body.trialEndsAt != null) {
    ctx.addIssue({ code: 'custom', path: ['trialEndsAt'], message: 'Uji coba hanya untuk paket Pemula.' });
  }
  if (body.plan === 'pemula' && body.periodEndsAt != null) {
    ctx.addIssue({ code: 'custom', path: ['periodEndsAt'], message: 'Paket Pemula gratis, tidak punya masa berlaku berbayar.' });
  }
});

export const adminStoreOrdersToday = z.object({
  storeId: id,
  generatedAt: dateTime,
  timezone: z.string().describe('Zona waktu toko; "hari ini" menurut zona ini'),
  total: count,
  byStatus: z.object(Object.fromEntries(ORDER_STATUSES.map((status) => [status, count])) as Record<(typeof ORDER_STATUSES)[number], z.ZodInt>),
});

export const approveBody = z.strictObject({ slug: slugSchema });

/** Free store links for an application, best first: the name, then with its market, stall or city, then numbered. Never more than five. */
export const slugSuggestions = z.object({ items: z.array(slugSchema).max(5) });

export const approveResponse = z.object({ storeId: id });
