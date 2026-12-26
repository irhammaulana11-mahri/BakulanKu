import { schema as s } from '@bakulanku/db';
import { type apiSchema } from '@bakulanku/shared';
import { and, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';
import { findWorker } from './payroll-support';
import { audit, refusalOf, rulesOf } from './payroll-kit';

/** Reading and setting the pay rule of a worker. */
export function payRuleHandlers(deps: StoreDeps): Record<string, Handler> {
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
  };
}
