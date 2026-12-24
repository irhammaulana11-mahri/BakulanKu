/**
 * Team stage 2: pay rules, advances and payslips. A slip is computed from the attendance and the rule when it is previewed, and frozen when it
 * is paid: paying writes the slip, its lines, one `gaji` expense and one cash entry in one transaction. Cancelling reverses them (kas.koreksi).
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { ATTENDANCE_STATUSES, computePayslip, monthRange, scheduledDates, weekRange, type apiSchema, type PayDay, type PayLine, type PayRule } from '@bakulanku/shared';
import { and, asc, desc, eq, gt, gte, lte, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { periodReport } from './cash-book';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type Slip = z.infer<typeof apiSchema.payslip>;
type SlipRow = typeof s.payslips.$inferSelect;
type PreviewBody = z.infer<typeof apiSchema.payslipPreviewBody>;

const NO_WORKER = { code: 'pekerja_tidak_ada', message: 'Pekerja tidak ditemukan di lapak ini.' };
const NO_SLIP = { code: 'slip_tidak_ada', message: 'Slip gaji tidak ditemukan.' };
const NOT_A_WORKER = { code: 'bukan_pekerja', message: 'Anda belum terdaftar sebagai pekerja. Minta pemilik menghubungkan akun Anda.' };
const MAX_PERIOD_DAYS = 31;
const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;

const ruleView = (row: typeof s.payRules.$inferSelect): z.infer<typeof apiSchema.payRule> => ({
  kind: row.kind, amount: row.amount, percentBp: row.percentBp, paidLeave: row.paidLeave, paidSick: row.paidSick, effectiveFrom: row.effectiveFrom,
});

async function findWorker(tx: Transaction, storeId: string, workerId: string, lock = false) {
  const query = tx.select().from(s.workers).where(and(eq(s.workers.id, workerId), eq(s.workers.storeId, storeId)));
  const [row] = await (lock ? query.for('update') : query);
  if (!row) throw new Refused(404, NO_WORKER.code, NO_WORKER.message);
  return row;
}

/** The rule in force on `date`: the latest one that started on or before it. */
async function ruleOn(tx: Transaction, workerId: string, date: string) {
  const [row] = await tx.select().from(s.payRules)
    .where(and(eq(s.payRules.workerId, workerId), lte(s.payRules.effectiveFrom, date))).orderBy(desc(s.payRules.effectiveFrom)).limit(1);
  return row;
}

/** A period is a whole week or month for weekly and monthly pay, and a free range for daily pay and profit share; never in the future. */
function checkPeriod(kind: PayRule['kind'], from: string, to: string, today: string) {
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

interface Computed { worker: typeof s.workers.$inferSelect; rule: PayRule; slip: ReturnType<typeof computePayslip>; lines: PayLine[]; balance: number; advances: (typeof s.advances.$inferSelect)[] }

async function compute(tx: Transaction, storeId: string, body: PreviewBody, today: string, worker: typeof s.workers.$inferSelect): Promise<Computed> {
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

const LABEL = { gaji_pokok: 'Gaji pokok', potongan_absen: 'Potongan tidak masuk', kasbon: 'Cicilan kasbon' } as const;

function view(c: Computed, body: PreviewBody, saved?: { id: string; status: 'dibayar' | 'dibatalkan'; paidAt: Date }): Slip {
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
async function storedView(tx: Transaction, rows: SlipRow[]): Promise<Slip[]> {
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

type Req = Parameters<typeof context>[0];

export function payrollHandlers(deps: StoreDeps): Record<string, Handler> {
  const audit = (tx: Transaction, request: Req, action: string, objectType: string, objectId: string, detail: Record<string, unknown>, extra: { reason?: string; result?: 'berhasil' | 'ditolak' } = {}) => {
    const { store, userId } = context(request);
    return tx.insert(s.auditLogs).values({
      actorUserId: userId, actorRole: store.role, action, result: extra.result ?? 'berhasil', category: 'keuangan', storeId: store.storeId,
      objectType, objectId, reason: extra.reason, detail,
    });
  };
  const refusalOf = (action: string, objectType: string, objectId?: string) => ({ action, category: 'keuangan' as const, objectType, objectId });

  const rulesOf = async (tx: Transaction, workerId: string, today: string) => {
    const rows = await tx.select().from(s.payRules).where(eq(s.payRules.workerId, workerId)).orderBy(desc(s.payRules.effectiveFrom));
    const current = rows.find((row) => row.effectiveFrom <= today);
    return { current: current ? ruleView(current) : null, history: rows.map(ruleView) };
  };

  /** A refusal is returned, not thrown, so the transaction commits and keeps the audit row of the refused attempt (rule 4). */
  async function cancelSlip(tx: Transaction, request: Req, now: Date): Promise<Slip | Refused> {
    const { payslipId } = request.params as { payslipId: string };
    const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
    const { store, userId } = context(request);
    const refuse = async (status: number, code: string, answer: string) => {
      await audit(tx, request, 'slip.batal', 'slip_gaji', payslipId, { code }, { reason, result: 'ditolak' });
      return new Refused(status, code, answer);
    };
    const [slip] = await tx.select().from(s.payslips).where(and(eq(s.payslips.id, payslipId), eq(s.payslips.storeId, store.storeId))).for('update');
    if (!slip) return refuse(404, NO_SLIP.code, NO_SLIP.message);
    if (slip.status === 'dibatalkan') return refuse(409, 'sudah_dibatalkan', 'Slip gaji ini sudah dibatalkan.');

    if (slip.expenseId) {
      const [original] = await tx.select().from(s.cashEntries).where(and(
        eq(s.cashEntries.storeId, store.storeId), eq(s.cashEntries.expenseId, slip.expenseId), sql`${s.cashEntries.reversesId} is null`));
      if (!original) throw new Error(`payslip ${slip.id} has no cash entry`);
      const [corrected] = await tx.select({ id: s.cashEntries.id }).from(s.cashEntries).where(eq(s.cashEntries.reversesId, original.id));
      if (corrected) return refuse(409, 'kas_sudah_dikoreksi', 'Uang keluar untuk slip ini sudah dikoreksi di buku kas.');
      await tx.insert(s.cashEntries).values({
        storeId: store.storeId, direction: 'masuk', amount: original.amount, source: 'koreksi', expenseId: slip.expenseId,
        reversesId: original.id, description: reason, date: original.date, recordedBy: userId,
      });
      await tx.update(s.expenses).set({ voidedAt: now, voidedBy: userId }).where(eq(s.expenses.id, slip.expenseId));
    }
    // The instalments go back to the advances they came from.
    const instalments = await tx.select().from(s.payslipLines).where(and(eq(s.payslipLines.payslipId, slip.id), eq(s.payslipLines.kind, 'kasbon')));
    for (const line of instalments) {
      if (line.advanceId) await tx.update(s.advances).set({ balance: sql`${s.advances.balance} + ${line.amount}` }).where(eq(s.advances.id, line.advanceId));
    }
    const [done] = await tx.update(s.payslips).set({ status: 'dibatalkan', cancelledBy: userId, cancelledAt: now }).where(eq(s.payslips.id, slip.id)).returning();
    await audit(tx, request, 'slip.batal', 'slip_gaji', slip.id, { total: slip.total, workerId: slip.workerId, from: slip.periodStart, to: slip.periodEnd }, { reason });
    return (await storedView(tx, [done!]))[0]!;
  }

  return {
    [`GET ${M}/workers/:workerId/pay-rule`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const { workerId } = request.params as { workerId: string };
      await findWorker(tx, context(request).store.storeId, workerId);
      return rulesOf(tx, workerId, today);
    }),

    [`PUT ${M}/workers/:workerId/pay-rule`]: (request, reply) => {
      const { workerId } = request.params as { workerId: string };
      return inStore(deps, request, reply, async (tx, today) => {
        const body = request.body as z.infer<typeof apiSchema.payRuleBody>;
        const { store, userId } = context(request);
        await findWorker(tx, store.storeId, workerId, true);
        const effectiveFrom = body.effectiveFrom ?? today;
        const [clash] = await tx.select({ id: s.payRules.id }).from(s.payRules).where(and(eq(s.payRules.workerId, workerId), eq(s.payRules.effectiveFrom, effectiveFrom)));
        if (clash) throw new Refused(409, 'aturan_sudah_ada', 'Sudah ada aturan gaji yang berlaku dari tanggal itu. Pilih tanggal lain.');
        await tx.insert(s.payRules).values({
          storeId: store.storeId, workerId, effectiveFrom, kind: body.kind, amount: body.amount ?? null, percentBp: body.percentBp ?? null,
          paidLeave: body.paidLeave, paidSick: body.paidSick, createdBy: userId,
        });
        await audit(tx, request, 'gaji.aturan', 'pekerja', workerId, { kind: body.kind, amount: body.amount ?? null, percentBp: body.percentBp ?? null, effectiveFrom });
        return rulesOf(tx, workerId, today);
      }, refusalOf('gaji.aturan', 'pekerja', workerId));
    },

    [`POST ${M}/payslips/preview`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const body = request.body as PreviewBody;
      const worker = await findWorker(tx, context(request).store.storeId, body.workerId);
      return view(await compute(tx, context(request).store.storeId, body, today, worker), body);
    }),

    [`POST ${M}/payslips`]: (request, reply) => {
      const body = request.body as PreviewBody;
      return inStore(deps, request, reply, async (tx, today) => {
        const { store, userId } = context(request);
        const idem = request.headers['idempotency-key'] as string;
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`slip:${store.storeId}:${idem}`}, 0))`);
        const worker = await findWorker(tx, store.storeId, body.workerId, true);

        const [earlier] = await tx.select().from(s.payslips).where(and(eq(s.payslips.storeId, store.storeId), eq(s.payslips.idempotencyKey, idem)));
        if (earlier) {
          if (earlier.workerId !== worker.id || earlier.periodStart !== body.from || earlier.periodEnd !== body.to) {
            throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk slip lain. Muat ulang lalu coba lagi.');
          }
          reply.status(201);
          return (await storedView(tx, [earlier]))[0]!;
        }
        const paid = await tx.select().from(s.payslips).where(and(
          eq(s.payslips.workerId, worker.id), eq(s.payslips.status, 'dibayar'), lte(s.payslips.periodStart, body.to), gte(s.payslips.periodEnd, body.from)));
        if (paid.some((row) => row.periodStart === body.from && row.periodEnd === body.to)) {
          throw new Refused(409, 'sudah_dibayar', 'Slip gaji untuk periode ini sudah dibayar.');
        }
        if (paid.length > 0) throw new Refused(409, 'periode_beririsan', 'Periode ini beririsan dengan slip gaji yang sudah dibayar.');

        const c = await compute(tx, store.storeId, body, today, worker);
        const { slip } = c;
        let expenseId: string | null = null;
        if (slip.total > 0) {
          const note = `Gaji ${worker.name}, ${body.from} sampai ${body.to}`;
          const [expense] = await tx.insert(s.expenses).values({
            storeId: store.storeId, category: 'gaji', amount: slip.total, note, date: today, recordedBy: userId, idempotencyKey: `slip:${idem}`,
          }).returning({ id: s.expenses.id });
          expenseId = expense!.id;
          await tx.insert(s.cashEntries).values({
            storeId: store.storeId, direction: 'keluar', amount: slip.total, source: 'pengeluaran', expenseId, description: note, date: today, recordedBy: userId,
          });
        }
        const [saved] = await tx.insert(s.payslips).values({
          storeId: store.storeId, workerId: worker.id, periodStart: body.from, periodEnd: body.to, kind: c.rule.kind, base: slip.base,
          absenceDeduction: slip.absenceDeduction, additions: slip.additions, manualDeductions: slip.manualDeductions, advanceDeduction: slip.advanceDeduction,
          total: slip.total, daysPresent: slip.counts.hadir, daysLeave: slip.counts.izin, daysSick: slip.counts.sakit, daysAbsent: slip.counts.alpa,
          daysScheduled: slip.counts.scheduled, daysUnpaid: slip.unpaidDays, status: 'dibayar', expenseId, idempotencyKey: idem, paidBy: userId,
          paidAt: deps.now(),
        }).returning();

        const lines: (typeof s.payslipLines.$inferInsert)[] = [];
        const push = (kind: (typeof s.payslipLines.$inferInsert)['kind'], label: string, amount: number, advanceId?: string) => {
          if (amount > 0) lines.push({ storeId: store.storeId, payslipId: saved!.id, kind, label, amount, advanceId: advanceId ?? null });
        };
        push('gaji_pokok', LABEL.gaji_pokok, slip.base);
        push('potongan_absen', LABEL.potongan_absen, slip.absenceDeduction);
        for (const line of c.lines) push(line.kind, line.label, line.amount);
        // The oldest advance is paid back first.
        let left = slip.advanceDeduction;
        for (const advance of c.advances) {
          if (left <= 0) break;
          const take = Math.min(left, advance.balance);
          await tx.update(s.advances).set({ balance: advance.balance - take }).where(eq(s.advances.id, advance.id));
          push('kasbon', LABEL.kasbon, take, advance.id);
          left -= take;
        }
        if (lines.length > 0) await tx.insert(s.payslipLines).values(lines);
        await audit(tx, request, 'slip.bayar', 'slip_gaji', saved!.id, { workerId: worker.id, from: body.from, to: body.to, total: slip.total, advanceDeduction: slip.advanceDeduction });
        reply.status(201);
        return (await storedView(tx, [saved!]))[0]!;
      }, refusalOf('slip.bayar', 'slip_gaji'));
    },

    [`GET ${M}/payslips`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.payslipQuery>;
      const { store } = context(request);
      const conditions = [eq(s.payslips.storeId, store.storeId),
        ...(query.workerId ? [eq(s.payslips.workerId, query.workerId)] : []),
        ...(query.from ? [gte(s.payslips.periodStart, query.from)] : []), ...(query.to ? [lte(s.payslips.periodStart, query.to)] : [])];
      const rows = await tx.select().from(s.payslips).where(and(...conditions)).orderBy(desc(s.payslips.periodStart), desc(s.payslips.paidAt)).limit(200);
      return { items: await storedView(tx, rows) };
    }),

    [`POST ${M}/payslips/:payslipId/cancel`]: async (request, reply) => {
      const outcome = await inStore(deps, request, reply, (tx) => cancelSlip(tx, request, deps.now()));
      return outcome instanceof Refused ? reply.status(outcome.status).send({ error: { code: outcome.code, message: outcome.answer } }) : outcome;
    },

    [`GET ${M}/workers/:workerId/advances`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { workerId } = request.params as { workerId: string };
      await findWorker(tx, context(request).store.storeId, workerId);
      const rows = await tx.select().from(s.advances).where(eq(s.advances.workerId, workerId)).orderBy(desc(s.advances.date), desc(s.advances.createdAt));
      return {
        items: rows.map((row) => ({ id: row.id, amount: row.amount, balance: row.balance, date: row.date, note: row.note })),
        totalBalance: rows.reduce((sum, row) => sum + row.balance, 0),
      };
    }),

    [`POST ${M}/workers/:workerId/advances`]: (request, reply) => {
      const { workerId } = request.params as { workerId: string };
      return inStore(deps, request, reply, async (tx, today) => {
        const body = request.body as z.infer<typeof apiSchema.advanceBody>;
        const { store, userId } = context(request);
        const idem = request.headers['idempotency-key'] as string;
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`kasbon:${store.storeId}:${idem}`}, 0))`);
        const worker = await findWorker(tx, store.storeId, workerId, true);
        const key = `kasbon:${idem}`;
        const [earlier] = await tx.select().from(s.expenses).where(and(eq(s.expenses.storeId, store.storeId), eq(s.expenses.idempotencyKey, key)));
        if (earlier) {
          const [again] = await tx.select().from(s.advances).where(and(eq(s.advances.expenseId, earlier.id), eq(s.advances.workerId, worker.id)));
          if (!again || again.amount !== body.amount) throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk kasbon lain. Muat ulang lalu coba lagi.');
          reply.status(201);
          return { id: again.id, amount: again.amount, balance: again.balance, date: again.date, note: again.note };
        }
        if (!worker.active) throw new Refused(409, 'pekerja_nonaktif', 'Pekerja ini sudah dinonaktifkan.');
        const date = body.date ?? today;
        if (date > today) throw new Refused(400, 'tanggal_nanti', 'Tanggal kasbon tidak boleh lewat dari hari ini.');
        const note = body.note || null;
        const [expense] = await tx.insert(s.expenses).values({
          storeId: store.storeId, category: 'gaji', amount: body.amount, note: `Kasbon ${worker.name}`, date, recordedBy: userId, idempotencyKey: key,
        }).returning({ id: s.expenses.id });
        await tx.insert(s.cashEntries).values({
          storeId: store.storeId, direction: 'keluar', amount: body.amount, source: 'pengeluaran', expenseId: expense!.id, description: `Kasbon ${worker.name}`, date, recordedBy: userId,
        });
        const [row] = await tx.insert(s.advances).values({
          storeId: store.storeId, workerId: worker.id, amount: body.amount, balance: body.amount, date, note, expenseId: expense!.id, createdBy: userId,
        }).returning();
        await audit(tx, request, 'kasbon.beri', 'pekerja', worker.id, { amount: body.amount, date });
        reply.status(201);
        return { id: row!.id, amount: row!.amount, balance: row!.balance, date: row!.date, note: row!.note };
      }, refusalOf('kasbon.beri', 'pekerja', workerId));
    },

    [`GET ${M}/team/recap`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { store } = context(request);
      const { month } = request.query as z.infer<typeof apiSchema.attendanceQuery>;
      const { from, to } = monthRange(month);
      const workers = await tx.select().from(s.workers).where(eq(s.workers.storeId, store.storeId)).orderBy(desc(s.workers.active), asc(s.workers.name), asc(s.workers.id));
      const days = await tx.select({ workerId: s.attendance.workerId, status: s.attendance.status }).from(s.attendance)
        .where(and(eq(s.attendance.storeId, store.storeId), gte(s.attendance.date, from), lte(s.attendance.date, to)));
      // A slip belongs to the month its period starts in; a cancelled slip is not pay.
      const slips = await tx.select({ workerId: s.payslips.workerId, total: s.payslips.total }).from(s.payslips)
        .where(and(eq(s.payslips.storeId, store.storeId), eq(s.payslips.status, 'dibayar'), gte(s.payslips.periodStart, from), lte(s.payslips.periodStart, to)));
      const advances = await tx.select().from(s.advances).where(eq(s.advances.storeId, store.storeId));
      const rows = workers.map((worker) => {
        const counts = Object.fromEntries(ATTENDANCE_STATUSES.map((status) => [status, 0])) as Record<(typeof ATTENDANCE_STATUSES)[number], number>;
        for (const day of days) if (day.workerId === worker.id) counts[day.status] += 1;
        const mine = advances.filter((advance) => advance.workerId === worker.id);
        return {
          workerId: worker.id, name: worker.name, task: worker.task, active: worker.active, counts,
          paid: slips.filter((slip) => slip.workerId === worker.id).reduce((sum, slip) => sum + slip.total, 0),
          advancesGiven: mine.filter((advance) => advance.date >= from && advance.date <= to).reduce((sum, advance) => sum + advance.amount, 0),
          advanceBalance: mine.reduce((sum, advance) => sum + advance.balance, 0),
        };
      });
      const total = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((sum, row) => sum + pick(row), 0);
      return { month, workers: rows, totals: { paid: total((r) => r.paid), advancesGiven: total((r) => r.advancesGiven), advanceBalance: total((r) => r.advanceBalance) } };
    }),

    [`GET ${M}/payslips/me`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { store, userId } = context(request);
      const [own] = await tx.select().from(s.workers).where(and(eq(s.workers.storeId, store.storeId), eq(s.workers.userId, userId)));
      if (!own) throw new Refused(404, NOT_A_WORKER.code, NOT_A_WORKER.message);
      const rows = await tx.select().from(s.payslips)
        .where(and(eq(s.payslips.workerId, own.id), eq(s.payslips.status, 'dibayar'))).orderBy(desc(s.payslips.periodStart)).limit(60);
      return { items: await storedView(tx, rows) };
    }),
  };
}
