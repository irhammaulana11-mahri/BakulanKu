/**
 * W-07d stage 3b: what the owner sees on the subscription page. The invoices come through row-level security (the owner of
 * this store only). The platform's bank account comes only from `rekening_platform_untuk_toko`, which answers while the store
 * has an unpaid invoice and the account is filled in; nowhere else can an owner read it. Nothing is paid here.
 */
import { schema as s } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { desc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type Billing = z.infer<typeof apiSchema.merchantBilling>;
const SHOWN = 24;

export function billingHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/billing`]: (request, reply) => {
      // The answer can carry the platform's bank account: no browser or proxy may keep a copy of it.
      void reply.header('Cache-Control', 'no-store');
      return inStore(deps, request, reply, async (tx): Promise<Billing> => {
      const { store } = context(request);
      if (store.parentStoreId) throw new Refused(409, 'langganan_di_lapak_utama', 'Langganan diatur dari lapak utama Anda.');
      const [sub] = await tx.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, store.storeId));
      const invoices = await tx.select().from(s.invoices).where(eq(s.invoices.storeId, store.storeId))
        .orderBy(desc(s.invoices.periodStart)).limit(SHOWN);
      const { rows } = await tx.execute<{ bank: string; nomor_rekening: string; nama_pemilik: string }>(
        sql`select bank, nomor_rekening, nama_pemilik from rekening_platform_untuk_toko(${store.storeId})`);
      const account = rows[0];
      return {
        plan: sub?.plan ?? 'pemula', cycle: sub?.cycle ?? 'bulanan', periodEndsAt: sub?.currentPeriodEndsAt?.toISOString() ?? null,
        // Left out: the identity at a payment provider, and the admin's transfer note.
        invoices: invoices.map((i) => ({
          id: i.id, plan: i.plan as Billing['invoices'][number]['plan'], cycle: i.cycle, amount: i.amount, status: i.status,
          periodStart: i.periodStart, periodEnd: i.periodEnd, dueDate: i.dueDate, paidAt: i.paidAt?.toISOString() ?? null,
        })),
        payTo: account ? { bankName: account.bank as NonNullable<Billing['payTo']>['bankName'], accountNumber: account.nomor_rekening, accountHolder: account.nama_pemilik } : null,
      };
    });
    },
  };
}
