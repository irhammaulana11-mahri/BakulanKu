import { schema as s } from '@bakulanku/db';
import { ATTENDANCE_STATUSES, monthRange, type apiSchema } from '@bakulanku/shared';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, type StoreDeps } from './store-scope';

/** The team recap. */
export function teamRecapHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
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
  };
}
