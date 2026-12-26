/** What the payroll routes share: types, refusals, period checks, and how a slip is computed and shown. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { computePayslip, monthRange, scheduledDates, weekRange, type apiSchema, type PayDay, type PayLine, type PayRule } from '@bakulanku/shared';
import { and, asc, desc, eq, gt, gte, lte, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { periodReport } from './cash-book';
import { context, Refused } from './store-scope';

export type Slip = z.infer<typeof apiSchema.payslip>;

export type SlipRow = typeof s.payslips.$inferSelect;

export type PreviewBody = z.infer<typeof apiSchema.payslipPreviewBody>;

export const NO_WORKER = { code: 'pekerja_tidak_ada', message: 'Pekerja tidak ditemukan di lapak ini.' };

export const NO_SLIP = { code: 'slip_tidak_ada', message: 'Slip gaji tidak ditemukan.' };

export const NOT_A_WORKER = { code: 'bukan_pekerja', message: 'Anda belum terdaftar sebagai pekerja. Minta pemilik menghubungkan akun Anda.' };

export const MAX_PERIOD_DAYS = 31;

export const DAY = 86_400_000;

export const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;

export const ruleView = (row: typeof s.payRules.$inferSelect): z.infer<typeof apiSchema.payRule> => ({
  kind: row.kind, amount: row.amount, percentBp: row.percentBp, paidLeave: row.paidLeave, paidSick: row.paidSick, effectiveFrom: row.effectiveFrom,
});

export async function findWorker(tx: Transaction, storeId: string, workerId: string, lock = false) {
  const query = tx.select().from(s.workers).where(and(eq(s.workers.id, workerId), eq(s.workers.storeId, storeId)));
  const [row] = await (lock ? query.for('update') : query);
  if (!row) throw new Refused(404, NO_WORKER.code, NO_WORKER.message);
  return row;
}

/** The rule in force on `date`: the latest one that started on or before it. */
export async function ruleOn(tx: Transaction, workerId: string, date: string) {
  const [row] = await tx.select().from(s.payRules)
    .where(and(eq(s.payRules.workerId, workerId), lte(s.payRules.effectiveFrom, date))).orderBy(desc(s.payRules.effectiveFrom)).limit(1);
  return row;
}

/** A period is a whole week or month for weekly and monthly pay, and a free range for daily pay and profit share; never in the future. */
export function checkPeriod(kind: PayRule['kind'], from: string, to: string, today: string) {
  if (from > to) throw new Refused(400, 'rentang_tanggal', 'Tanggal awal tidak boleh sesudah tanggal akhir.');
  if (days(from, to) > MAX_PERIOD_DAYS) throw new Refused(400, 'rentang_terlalu_panjang', `Slip gaji paling lama ${MAX_PERIOD_DAYS} hari. Pilih periode yang lebih pendek.`);
  if (kind === 'bulanan') {
    const month = monthRange(from.slice(0, 7));
    if (month.from !== from || month.to !== to) throw new Refused(400, 'periode_tidak_sesuai', 'Gaji bulanan dihitung untuk satu bulan penuh, dari tanggal 1 sampai akhir bulan.');
  }
  if (kind === 'mingguan') {
    const week = weekRange(from);
    if (week.from !== from || week.to !== to) throw new Refused(400, 'periode_tidak_sesuai', 'Gaji mingguan dihitung untuk satu minggu penuh, Senin sampai Minggu.');
  }
  const over = kind === 'harian' || kind === 'bagi_hasil' ? to > today : to >= today;
  if (over) throw new Refused(400, 'periode_belum_selesai', 'Periode ini belum selesai. Bayar gaji setelah periodenya lewat.');
}

export interface Computed { worker: typeof s.workers.$inferSelect; rule: PayRule; slip: ReturnType<typeof computePayslip>; lines: PayLine[]; balance: number; advances: (typeof s.advances.$inferSelect)[] }

export async function compute(tx: Transaction, storeId: string, body: PreviewBody, today: string, worker: typeof s.workers.$inferSelect): Promise<Computed> {
  if (body.from > body.to) throw new Refused(400, 'rentang_tanggal', 'Tanggal awal tidak boleh sesudah tanggal akhir.');
  const stored = await ruleOn(tx, worker.id, body.from);
  if (!stored) throw new Refused(409, 'aturan_belum_ada', 'Atur gaji pekerja ini dulu, dari tanggal yang berlaku untuk periode ini.');
  checkPeriod(stored.kind, body.from, body.to, today);
  const rule: PayRule = { kind: stored.kind, amount: stored.amount, percentBp: stored.percentBp, paidLeave: stored.paidLeave, paidSick: stored.paidSick };
  const marks = await tx.select({ date: s.attendance.date, status: s.attendance.status }).from(s.attendance)
    .where(and(eq(s.attendance.workerId, worker.id), gte(s.attendance.date, body.from), lte(s.attendance.date, body.to)));
  const byDate = new Map(marks.map((row) => [row.date, row.status]));
  const payDays: PayDay[] = scheduledDates(worker.workDays, body.from, body.to).map((date) => ({ date, status: byDate.get(date) ?? null }));
  const revenue = rule.kind === 'bagi_hasil'
    ? (await periodReport(tx, storeId, body.from, body.to)).inByChannel.reduce((sum, row) => sum + row.amount, 0) : 0;
  const advances = await tx.select().from(s.advances)
    .where(and(eq(s.advances.workerId, worker.id), gt(s.advances.balance, 0))).orderBy(asc(s.advances.date), asc(s.advances.createdAt));
  const balance = advances.reduce((sum, row) => sum + row.balance, 0);
  if (body.advanceDeduction > balance) throw new Refused(409, 'kasbon_melebihi_sisa', 'Cicilan kasbon lebih besar dari sisa kasbon pekerja ini.');
  const slip = computePayslip({ rule, days: payDays, revenue, lines: body.lines, advanceDeduction: body.advanceDeduction, advanceBalance: balance });
  return { worker, rule, slip, lines: body.lines, balance, advances };
}

export const LABEL = { gaji_pokok: 'Gaji pokok', potongan_absen: 'Potongan tidak masuk', kasbon: 'Cicilan kasbon' } as const;

export function view(c: Computed, body: PreviewBody, saved?: { id: string; status: 'dibayar' | 'dibatalkan'; paidAt: Date }): Slip {
  const { slip } = c;
  const lines: Slip['lines'] = [
    ...(slip.base > 0 ? [{ kind: 'gaji_pokok' as const, label: LABEL.gaji_pokok, amount: slip.base }] : []),
    ...(slip.absenceDeduction > 0 ? [{ kind: 'potongan_absen' as const, label: LABEL.potongan_absen, amount: slip.absenceDeduction }] : []),
    ...c.lines.map((line) => ({ kind: line.kind, label: line.label, amount: line.amount })),
    ...(slip.advanceDeduction > 0 ? [{ kind: 'kasbon' as const, label: LABEL.kasbon, amount: slip.advanceDeduction }] : []),
  ];
  return {
    id: saved?.id ?? null, workerId: c.worker.id, name: c.worker.name, from: body.from, to: body.to, kind: c.rule.kind,
    base: slip.base, absenceDeduction: slip.absenceDeduction, additions: slip.additions, manualDeductions: slip.manualDeductions,
    advanceDeduction: slip.advanceDeduction, total: slip.total,
    counts: { hadir: slip.counts.hadir, izin: slip.counts.izin, sakit: slip.counts.sakit, alpa: slip.counts.alpa, unrecorded: slip.counts.unrecorded, scheduled: slip.counts.scheduled },
    unpaidDays: slip.unpaidDays, warnings: slip.warnings, lines, advanceBalance: c.balance,
    status: saved?.status ?? null, paidAt: saved?.paidAt.toISOString() ?? null,
  };
}

/** A slip as it was frozen when it was paid. */
export async function storedView(tx: Transaction, rows: SlipRow[]): Promise<Slip[]> {
  if (rows.length === 0) return [];
  const names = new Map((await tx.select({ id: s.workers.id, name: s.workers.name }).from(s.workers)).map((w) => [w.id, w.name]));
  const lines = await tx.select().from(s.payslipLines).where(sql`${s.payslipLines.payslipId} in ${rows.map((row) => row.id)}`);
  return rows.map((row) => ({
    id: row.id, workerId: row.workerId, name: names.get(row.workerId) ?? '', from: row.periodStart, to: row.periodEnd, kind: row.kind,
    base: row.base, absenceDeduction: row.absenceDeduction, additions: row.additions, manualDeductions: row.manualDeductions,
    advanceDeduction: row.advanceDeduction, total: row.total,
    counts: {
      hadir: row.daysPresent, izin: row.daysLeave, sakit: row.daysSick, alpa: row.daysAbsent,
      unrecorded: Math.max(0, row.daysScheduled - row.daysPresent - row.daysLeave - row.daysSick - row.daysAbsent), scheduled: row.daysScheduled,
    },
    unpaidDays: row.daysUnpaid, warnings: [], advanceBalance: 0,
    lines: lines.filter((line) => line.payslipId === row.id).map((line) => ({ kind: line.kind, label: line.label, amount: line.amount })),
    status: row.status, paidAt: row.paidAt.toISOString(),
  }));
}

export type Req = Parameters<typeof context>[0];
