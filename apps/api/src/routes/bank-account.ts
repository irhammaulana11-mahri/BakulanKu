/**
 * W-07d stage 3a: the store's own bank account. The number never leaves the server whole: the owner sees the last four
 * digits and types the whole number again to change it. Changing it is a sensitive action (rule 4): the guard asks for the
 * WhatsApp code first, and here the change, its audit row and the end of the owner's other sessions happen in one transaction.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { revokeOtherSessions, sessionIsLive } from '../session';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type Body = z.infer<typeof apiSchema.bankAccountBody>;

/** The last four digits only. Shorter numbers (old data) are padded, so the answer keeps its shape. */
export const lastFour = (accountNumber: string) => accountNumber.slice(-4).padStart(4, '0');

async function viewOf(tx: Transaction, storeId: string) {
  const [account] = await tx.select().from(s.storeBankAccounts).where(eq(s.storeBankAccounts.storeId, storeId));
  if (!account) return { configured: false, bankName: null, accountNumberMasked: null, accountHolder: null, updatedAt: null };
  return {
    configured: true, bankName: account.bankName as (typeof apiSchema.bankAccount)['_output']['bankName'],
    accountNumberMasked: `••••${lastFour(account.accountNumber)}`, accountHolder: account.accountHolder,
    updatedAt: account.updatedAt.toISOString(),
  };
}

export function bankAccountHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/bank-account`]: (request, reply) => inStore(deps, request, reply, (tx) => viewOf(tx, context(request).store.storeId)),

    [`PUT ${M}/bank-account`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { store, userId } = context(request);
      const body = request.body as Body;
      const now = deps.now();
      // Lock the store first. `FOR UPDATE` on the account row locks nothing when there is no row yet, so two first fillings
      // would both read "nothing before" and the audit row of the second would be wrong. Every change of one store is in line.
      await tx.select({ id: s.stores.id }).from(s.stores).where(eq(s.stores.id, store.storeId)).for('update');
      // The guard checked the session before this transaction; check again now that we hold the lock.
      if (!(await sessionIsLive(tx, request.session!, now))) {
        throw new Refused(401, 'sesi_berakhir', 'Sesi Anda sudah berakhir. Silakan masuk lagi.');
      }
      // The "before" in the audit row is now the account this change really replaces.
      const [before] = await tx.select().from(s.storeBankAccounts).where(eq(s.storeBankAccounts.storeId, store.storeId)).for('update');
      await tx.insert(s.storeBankAccounts).values({
        storeId: store.storeId, bankName: body.bankName, accountNumber: body.accountNumber, accountHolder: body.accountHolder, updatedAt: now,
      }).onConflictDoUpdate({
        target: s.storeBankAccounts.storeId,
        // The gateway account id is not ours to touch from here.
        set: { bankName: body.bankName, accountNumber: body.accountNumber, accountHolder: body.accountHolder, updatedAt: now },
      });
      const otherSessionsEnded = await revokeOtherSessions(tx, request.session!, now);
      await tx.insert(s.auditLogs).values({
        actorUserId: userId, actorRole: store.role, action: 'rekening.diubah', category: 'keuangan', storeId: store.storeId,
        objectType: 'rekening_toko', objectId: store.storeId,
        // Bank and last four digits only: never the whole number or the holder's name.
        detail: {
          firstTime: !before, bankBefore: before?.bankName ?? null, bankAfter: body.bankName,
          lastFourBefore: before ? lastFour(before.accountNumber) : null, lastFourAfter: lastFour(body.accountNumber),
          otherSessionsEnded,
        },
      });
      return viewOf(tx, store.storeId);
    }),
  };
}
