import { schema as s } from '@bakulanku/db';
import { type apiSchema } from '@bakulanku/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';
import { findWorker } from './payroll-support';
import { audit, refusalOf } from './payroll-kit';

/** Cash advances (kasbon) of a worker. */
export function advanceHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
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
  };
}
