/**
 * Feature 7, option A: the store's own static QRIS. The merchant registered it with their bank or provider, the money goes
 * straight to them, and nothing here talks to a payment provider. Changing it changes where buyers send money, so it is a
 * sensitive action (rule 4): the guard asks for re-authentication and audits refusals, and every change is audited here.
 * The audit row holds the merchant names only, never the code itself.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { checkStaticQris, QRIS_REFUSALS, type apiSchema } from '@bakulanku/shared';
import { and, eq, notInArray } from 'drizzle-orm';
import type { z } from 'zod';
import { sessionIsLive } from '../session';
import type { Handler } from './auth';
import { fail } from './errors';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type Body = z.infer<typeof apiSchema.storeQrisBody>;

async function viewOf(tx: Transaction, storeId: string) {
  const [row] = await tx.select().from(s.storeQris).where(eq(s.storeQris.storeId, storeId));
  if (!row) return { configured: false, merchantName: null, payload: null, updatedAt: null };
  return { configured: true, merchantName: row.merchantName, payload: row.payload, updatedAt: row.updatedAt.toISOString() };
}

export function qrisHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/qris`]: (request, reply) => inStore(deps, request, reply, (tx) => viewOf(tx, context(request).store.storeId)),

    [`PUT ${M}/qris`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { store, userId } = context(request);
      const check = checkStaticQris((request.body as Body).payload);
      if (!check.ok) throw new Refused(400, 'qris_tidak_valid', QRIS_REFUSALS[check.reason]);
      const payload = (request.body as Body).payload.trim();
      const now = deps.now();
      // Every change of one store is in line, so the "before" of the audit row is what this change really replaces.
      await tx.select({ id: s.stores.id }).from(s.stores).where(eq(s.stores.id, store.storeId)).for('update');
      // The guard checked the session before this transaction; check again now that we hold the lock.
      if (!(await sessionIsLive(tx, request.session!, deps.now()))) throw new Refused(401, 'perlu_masuk', 'Sesi Anda sudah berakhir. Silakan masuk lagi.');
      const [before] = await tx.select({ name: s.storeQris.merchantName }).from(s.storeQris).where(eq(s.storeQris.storeId, store.storeId));
      await tx.insert(s.storeQris).values({ storeId: store.storeId, payload, merchantName: check.merchantName, updatedBy: userId, updatedAt: now })
        .onConflictDoUpdate({ target: s.storeQris.storeId, set: { payload, merchantName: check.merchantName, updatedBy: userId, updatedAt: now } });
      await tx.insert(s.auditLogs).values({
        actorUserId: userId, actorRole: store.role, action: 'qris.diubah', category: 'keuangan', storeId: store.storeId,
        objectType: 'qris_toko', objectId: store.storeId, detail: { firstTime: !before, nameBefore: before?.name ?? null, nameAfter: check.merchantName },
      });
      return viewOf(tx, store.storeId);
    }),

    [`DELETE ${M}/qris`]: async (request, reply) => {
      const done = await inStore(deps, request, reply, async (tx) => {
        const { store, userId } = context(request);
        await tx.select({ id: s.stores.id }).from(s.stores).where(eq(s.stores.id, store.storeId)).for('update');
        // The guard checked the session before this transaction; check again now that we hold the lock.
          if (!(await sessionIsLive(tx, request.session!, deps.now()))) throw new Refused(401, 'perlu_masuk', 'Sesi Anda sudah berakhir. Silakan masuk lagi.');
        const [current] = await tx.select({ id: s.storeQris.storeId }).from(s.storeQris).where(eq(s.storeQris.storeId, store.storeId));
        if (current) {
          // Buyers may still be paying to this QRIS, and delivery orders can only be prepaid: do not pull it out from under them.
          const [unfinished] = await tx.select({ id: s.orders.id }).from(s.orders)
            .where(and(eq(s.orders.storeId, store.storeId), eq(s.orders.paymentMethod, 'qris'), notInArray(s.orders.status, ['selesai', 'dibatalkan']))).limit(1);
          const [bank] = await tx.select({ id: s.storeBankAccounts.storeId }).from(s.storeBankAccounts).where(eq(s.storeBankAccounts.storeId, store.storeId));
          const [shop] = await tx.select({ delivery: s.stores.deliveryEnabled }).from(s.stores).where(eq(s.stores.id, store.storeId));
          const refusal = unfinished
            ? new Refused(409, 'masih_ada_bayar_di_muka', 'Masih ada pesanan bayar di muka yang belum selesai. Selesaikan atau batalkan dulu, lalu hapus QRIS.')
            : shop?.delivery && !bank
              ? new Refused(409, 'pengiriman_butuh_bayar_di_muka', 'Pengiriman masih menyala dan toko belum punya rekening, padahal pesanan kirim wajib dibayar di muka. Matikan pengiriman atau tambahkan rekening dulu, baru hapus QRIS.')
              : null;
          if (refusal) {
            // Returned, not thrown, so the audit row of the refused attempt is kept (rule 4).
            await tx.insert(s.auditLogs).values({
              actorUserId: userId, actorRole: store.role, action: 'qris.hapus_ditolak', result: 'ditolak', category: 'keuangan', storeId: store.storeId,
              objectType: 'qris_toko', objectId: store.storeId, detail: { code: refusal.code },
            });
            return refusal;
          }
        }
        const removed = await tx.delete(s.storeQris).where(eq(s.storeQris.storeId, store.storeId)).returning({ name: s.storeQris.merchantName });
        if (removed.length) {
          await tx.insert(s.auditLogs).values({
            actorUserId: userId, actorRole: store.role, action: 'qris.dihapus', category: 'keuangan', storeId: store.storeId,
            objectType: 'qris_toko', objectId: store.storeId, detail: { name: removed[0]!.name },
          });
        }
        return true;
      });
      if (done instanceof Refused) return fail(reply, done.status, done.code, done.answer);
      return done === true ? reply.status(204).send() : done;
    },
  };
}
