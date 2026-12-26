import { schema as s } from '@bakulanku/db';
import { type apiSchema } from '@bakulanku/shared';
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';
import { type PreviewBody, NOT_A_WORKER, findWorker, compute, LABEL, view, storedView } from './payroll-support';
import { audit, refusalOf, cancelSlip } from './payroll-kit';

/** Previewing, issuing, listing and cancelling pay slips, and a worker reading their own. */
export function payslipHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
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
