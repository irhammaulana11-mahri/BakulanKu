/** Workers, attendance, pay rules, payslips and advances schemas. */
import { z } from 'zod';
import { ATTENDANCE_SOURCES, ATTENDANCE_STATUSES, WORKER_TASK_MAX, PAY_KINDS, PAYSLIP_LINE_KINDS, PAYSLIP_STATUSES } from './constants';
import { rupiahSchema } from './money';
import { id, date, dateTime, price } from './api-base';

/* ---------- team: workers and attendance (stage 1, PO 24 Des 2026) ---------- */
export const workDays = z.array(z.int().min(1).max(7)).min(1, 'Pilih hari kerja.').max(7)
  .refine((days) => new Set(days).size === days.length, 'Hari kerja tidak boleh dobel.');

export const workerTask = z.string().trim().min(1).max(WORKER_TASK_MAX);

export const attendanceStatus = z.enum(ATTENDANCE_STATUSES);

/** A person who works in a stall. `userId` is the employee account that records their own attendance, if they have one. */
export const worker = z.object({
  id, name: z.string(), task: z.string(), workDays: z.array(z.int()), userId: id.nullable(), active: z.boolean(),
  /** The name of the linked account as the owner typed it, so the list can say whose account it is. */
  linkedName: z.string().nullable(),
});

export const workerList = z.object({ limit: z.int(), activeCount: z.int(), items: z.array(worker) });

export const workerBody = z.strictObject({
  name: z.string().trim().min(2, 'Isi nama pekerja, paling sedikit 2 huruf.').max(80),
  task: workerTask.default('helper'),
  workDays: workDays.default([1, 2, 3, 4, 5, 6]),
  userId: id.optional(),
});

export const workerPatchBody = z.strictObject({
  name: z.string().trim().min(2, 'Isi nama pekerja, paling sedikit 2 huruf.').max(80).optional(),
  task: workerTask.optional(),
  workDays: workDays.optional(),
  /** `null` releases the account. */
  userId: id.nullable().optional(),
  active: z.boolean().optional(),
}).refine((body) => Object.keys(body).length > 0, 'Tidak ada yang diubah.');

export const attendanceQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Bulan harus berbentuk TTTT-BB, contoh 2026-12.') });

export const attendanceDay = z.object({
  date, status: attendanceStatus, clockIn: dateTime.nullable(), clockOut: dateTime.nullable(), note: z.string().nullable(), source: z.enum(ATTENDANCE_SOURCES),
});

export const attendanceCounts = z.object({ hadir: z.int(), izin: z.int(), sakit: z.int(), alpa: z.int(), libur: z.int() });

export const attendanceMonth = z.object({
  month: z.string(), today: date, timeZone: z.string(),
  workers: z.array(z.object({ workerId: id, name: z.string(), task: z.string(), active: z.boolean(), counts: attendanceCounts, days: z.array(attendanceDay) })),
});

export const teamRecap = z.object({
  month: z.string(),
  workers: z.array(z.object({
    workerId: id, name: z.string(), task: z.string(), active: z.boolean(), counts: attendanceCounts,
    paid: rupiahSchema, advancesGiven: rupiahSchema, advanceBalance: rupiahSchema,
  })),
  totals: z.object({ paid: rupiahSchema, advancesGiven: rupiahSchema, advanceBalance: rupiahSchema }),
});

export const attendanceBody = z.strictObject({
  status: attendanceStatus, clockIn: dateTime.optional(), clockOut: dateTime.optional(), note: z.string().trim().max(200).optional(),
});

export const myAttendance = z.object({
  workerId: id, name: z.string(), task: z.string(), today: date, timeZone: z.string(), todayRecord: attendanceDay.nullable(), days: z.array(attendanceDay),
});

/* ---------- team: payroll (stage 2, PO 24 Des 2026) ---------- */
export const payKind = z.enum(PAY_KINDS);

/** One pay rule. `amount` is rupiah for daily, weekly and monthly pay; `percentBp` is basis points (1% = 100) for profit share. */
export const payRule = z.object({
  kind: payKind, amount: rupiahSchema.nullable(), percentBp: z.int().nullable(), paidLeave: z.boolean(), paidSick: z.boolean(), effectiveFrom: date,
});

export const payRuleState = z.object({ current: payRule.nullable(), history: z.array(payRule) });

export const payRuleBody = z.strictObject({
  kind: payKind,
  amount: price.optional(),
  percentBp: z.int().min(1).max(10_000).optional(),
  /** Leave and sick days paid like a present day. Bawaan: izin tidak, sakit ya. */
  paidLeave: z.boolean().default(false),
  paidSick: z.boolean().default(true),
  /** From which day it applies; today when left out. */
  effectiveFrom: date.optional(),
}).superRefine((body, ctx) => {
  if (body.kind === 'bagi_hasil') {
    if (body.percentBp === undefined) ctx.addIssue({ code: 'custom', path: ['percentBp'], message: 'Isi persen bagi hasil.' });
    if (body.amount !== undefined) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Bagi hasil memakai persen, bukan nominal.' });
  } else {
    if (body.amount === undefined) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Isi nominal gaji.' });
    if (body.percentBp !== undefined) ctx.addIssue({ code: 'custom', path: ['percentBp'], message: 'Persen hanya untuk bagi hasil.' });
  }
});

export const payLine = z.strictObject({ kind: z.enum(['bonus', 'lembur', 'potongan']), label: z.string().trim().min(1, 'Isi keterangan.').max(60), amount: price });

export const payslipPreviewBody = z.strictObject({
  workerId: id, from: date, to: date, lines: z.array(payLine).max(20).default([]),
  /** The instalment of the worker's advances to take from this slip, oldest advance first. */
  advanceDeduction: rupiahSchema.default(0),
});

export const payslipPayBody = payslipPreviewBody;

export const payslipQuery = z.object({ workerId: id.optional(), from: date.optional(), to: date.optional() });

export const payslipCounts = z.object({ hadir: z.int(), izin: z.int(), sakit: z.int(), alpa: z.int(), unrecorded: z.int(), scheduled: z.int() });

/** A payslip. A preview has `id`, `status` and `paidAt` empty; a paid one has them and its numbers never change. */
export const payslip = z.object({
  id: id.nullable(), workerId: id, name: z.string(), from: date, to: date, kind: payKind,
  base: rupiahSchema, absenceDeduction: rupiahSchema, additions: rupiahSchema, manualDeductions: rupiahSchema, advanceDeduction: rupiahSchema, total: rupiahSchema,
  counts: payslipCounts, unpaidDays: z.int(), warnings: z.array(z.string()),
  lines: z.array(z.object({ kind: z.enum(['gaji_pokok', 'potongan_absen', ...PAYSLIP_LINE_KINDS, 'kasbon']), label: z.string(), amount: rupiahSchema })),
  /** What is left of the worker's advances, before this slip. */
  advanceBalance: rupiahSchema,
  status: z.enum(PAYSLIP_STATUSES).nullable(), paidAt: dateTime.nullable(),
});

export const payslipList = z.object({ items: z.array(payslip) });

export const advanceBody = z.strictObject({ amount: price, note: z.string().trim().max(200).optional(), date: date.optional() });

export const advance = z.object({ id, amount: rupiahSchema, balance: rupiahSchema, date, note: z.string().nullable() });

export const advanceList = z.object({ items: z.array(advance), totalBalance: rupiahSchema });
