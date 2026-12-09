/**
 * W-07d stage 1: an admin reads the plan and the invoices of one store and changes the plan by hand.
 * Billing is between the store and the platform, so reading needs no support grant (row-level security allows it).
 * A change needs a ticket and a reason, and runs in one transaction with its audit row. A refusal is audited too, so it is
 * returned (the transaction commits) instead of thrown. Only the four subscription fields change: the database grants
 * nothing more (migration 0011), and nothing here moves money.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema, effectivePlan } from '@bakulanku/shared';
import { desc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import { asAdmin, type AdminDeps } from './admin-common';
import type { Handler } from './auth';
import { fail } from './errors';

type Params = { targetStoreId: string };
export type Outcome<T> = { ok: T } | { refused: { status: number; code: string; message: string } };

export const NO_STORE = { status: 404, code: 'toko_tidak_terdaftar', message: 'Toko tidak ditemukan.' };
const NO_CHANGE = { status: 400, code: 'tidak_ada_perubahan', message: 'Tidak ada yang berubah dari pengaturan paket sekarang.' };
const INVOICES_SHOWN = 24;

const iso = (date: Date | null) => date?.toISOString() ?? null;
const same = (a: Date | null, b: Date | null) => (a?.getTime() ?? null) === (b?.getTime() ?? null);

export async function viewOf(tx: Transaction, row: typeof s.subscriptions.$inferSelect, now: Date) {
  const invoices = await tx.select().from(s.invoices).where(eq(s.invoices.storeId, row.storeId))
    .orderBy(desc(s.invoices.periodStart)).limit(INVOICES_SHOWN);
  return {
    storeId: row.storeId, plan: row.plan, cycle: row.cycle,
    trialEndsAt: iso(row.trialEndsAt), periodEndsAt: iso(row.currentPeriodEndsAt),
    effectivePlan: effectivePlan({ plan: row.plan, trialEndsAt: row.trialEndsAt, periodEndsAt: row.currentPeriodEndsAt }, now),
    // Left out on purpose: the identity of the invoice at the payment provider. The manual reference is ours (a transfer note).
    invoices: invoices.map((i) => ({
      id: i.id, plan: i.plan, amount: i.amount, status: i.status,
      periodStart: i.periodStart, periodEnd: i.periodEnd, dueDate: i.dueDate, paidAt: iso(i.paidAt),
      cycle: i.cycle, reference: i.manualReference,
    })),
  };
}

const snapshot = (row: typeof s.subscriptions.$inferSelect) => ({
  plan: row.plan, cycle: row.cycle, trialEndsAt: iso(row.trialEndsAt), periodEndsAt: iso(row.currentPeriodEndsAt),
});

export function adminSubscriptionHandlers(deps: AdminDeps & { now: () => Date }): Record<string, Handler> {
  const answer = async <T>(request: Parameters<Handler>[0], reply: Parameters<Handler>[1],
    work: (tx: Transaction, adminId: string) => Promise<Outcome<T>>) => {
    const outcome = await asAdmin(deps, request, reply, work);
    if (reply.sent) return reply;
    if ('refused' in outcome) return fail(reply, outcome.refused.status, outcome.refused.code, outcome.refused.message);
    return reply.send(outcome.ok);
  };

  return {
    'GET /v1/admin/stores/:targetStoreId/subscription': (request, reply) => answer(request, reply, async (tx): Promise<Outcome<unknown>> => {
      const { targetStoreId } = request.params as Params;
      const [row] = await tx.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, targetStoreId));
      return row ? { ok: await viewOf(tx, row, deps.now()) } : { refused: NO_STORE };
    }),

    'POST /v1/admin/stores/:targetStoreId/subscription/change': (request, reply) => answer(request, reply, async (tx, adminId): Promise<Outcome<unknown>> => {
      const { targetStoreId } = request.params as Params;
      const body = request.body as z.infer<typeof apiSchema.subscriptionChangeBody>;
      const audit = (result: 'berhasil' | 'ditolak', known: boolean, detail?: object) => tx.insert(s.auditLogs).values({
        actorUserId: adminId, actorRole: 'admin_platform', action: 'admin.paket_diubah', category: 'tagihan', result,
        // `toko_id` only for a store that exists (foreign key); the store's owner sees the row, like support access.
        storeId: known ? targetStoreId : null, objectType: 'toko', objectId: targetStoreId, reason: body.reason, ticketNumber: body.ticketNumber, detail,
      });
      // Locked, so two admins changing the same store at once cannot both pass the "something changes" check.
      const [current] = await tx.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, targetStoreId)).for('update');
      if (!current) {
        await audit('ditolak', false);
        return { refused: NO_STORE };
      }
      const next = {
        plan: body.plan,
        cycle: body.cycle ?? current.cycle,
        trialEndsAt: body.trialEndsAt === undefined ? current.trialEndsAt : body.trialEndsAt === null ? null : new Date(body.trialEndsAt),
        currentPeriodEndsAt: body.periodEndsAt === undefined ? current.currentPeriodEndsAt : body.periodEndsAt === null ? null : new Date(body.periodEndsAt),
      };
      // A trial belongs to Pemula and a paid period to the paid plans. A date left over from the other kind would come back
      // to life later: a paid store with a future trial date, lowered to Pemula, would be lifted back to Pedagang by it.
      if (next.plan !== 'pemula' && body.trialEndsAt === undefined) next.trialEndsAt = null;
      if (next.plan === 'pemula' && body.periodEndsAt === undefined) next.currentPeriodEndsAt = null;
      if (next.plan === current.plan && next.cycle === current.cycle && same(next.trialEndsAt, current.trialEndsAt)
        && same(next.currentPeriodEndsAt, current.currentPeriodEndsAt)) {
        await audit('ditolak', true, { before: snapshot(current) });
        return { refused: NO_CHANGE };
      }
      const [updated] = await tx.update(s.subscriptions).set(next).where(eq(s.subscriptions.storeId, targetStoreId)).returning();
      await audit('berhasil', true, { before: snapshot(current), after: snapshot(updated!) });
      return { ok: await viewOf(tx, updated!, deps.now()) };
    }),
  };
}
