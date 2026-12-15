/** Numbers a store takes no orders from. The store owns the list; the audit log keeps who added or lifted each one. */
import { schema as s } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

export function blockedNumberHandlers(deps: StoreDeps): Record<string, Handler> {
  const shown = (row: typeof s.blockedNumbers.$inferSelect) => ({ id: row.id, phone: row.phone, reason: row.reason, createdAt: row.createdAt.toISOString() });
  return {
    [`GET ${M}/blocked-numbers`]: (request, reply) => inStore(deps, request, reply, async (tx) => ({
      items: (await tx.select().from(s.blockedNumbers).where(eq(s.blockedNumbers.storeId, context(request).store.storeId))
        .orderBy(desc(s.blockedNumbers.createdAt))).map(shown),
    })),

    [`POST ${M}/blocked-numbers`]: async (request, reply) => {
      const body = request.body as z.infer<typeof apiSchema.blockNumberBody>;
      const answer = await inStore(deps, request, reply, async (tx) => {
        const { store, userId } = context(request);
        const [row] = await tx.insert(s.blockedNumbers).values({ storeId: store.storeId, phone: body.phone, reason: body.reason ?? null, createdBy: userId })
          .onConflictDoNothing().returning();
        if (!row) throw new Refused(409, 'sudah_diblokir', 'Nomor ini sudah diblokir.');
        await tx.insert(s.auditLogs).values({
          actorUserId: userId, actorRole: store.role, action: 'nomor.diblokir', category: 'akun', storeId: store.storeId,
          objectType: 'nomor_diblokir', objectId: row.id, reason: body.reason ?? null,
        });
        return shown(row);
      }, { action: 'nomor.diblokir', category: 'akun', objectType: 'nomor_diblokir', reason: body.reason });
      if (!reply.sent && answer && typeof answer === 'object' && 'id' in answer) reply.status(201);
      return answer;
    },

    [`DELETE ${M}/blocked-numbers/:blockedId`]: async (request, reply) => {
      const { blockedId } = request.params as { blockedId: string };
      const done = await inStore(deps, request, reply, async (tx) => {
        const { store, userId } = context(request);
        const [row] = await tx.delete(s.blockedNumbers)
          .where(and(eq(s.blockedNumbers.id, blockedId), eq(s.blockedNumbers.storeId, store.storeId))).returning();
        if (!row) throw new Refused(404, 'tidak_ditemukan', 'Nomor itu tidak ada di daftar blokir.');
        await tx.insert(s.auditLogs).values({
          actorUserId: userId, actorRole: store.role, action: 'nomor.dibuka_blokir', category: 'akun', storeId: store.storeId,
          objectType: 'nomor_diblokir', objectId: row.id,
        });
        return true;
      }, { action: 'nomor.dibuka_blokir', category: 'akun', objectType: 'nomor_diblokir', objectId: blockedId });
      return done === true ? reply.status(204).send() : done;
    },
  };
}
