/** The platform admin side of a plan request: list, read a proof, approve, refuse. */
import { withContext, schema as s, type Database, type Transaction } from '@bakulanku/db';
import { PLAN_LABELS, planApprovedMessage, planRefusedMessage, type apiSchema } from '@bakulanku/shared';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import type { FastifyReply } from 'fastify';
import type { z } from 'zod';
import { adminOf, asAdmin } from './admin-common';
import type { Handler } from './auth';
import { fail } from './errors';
import { type PlanRequestDeps, type Row, type Outcome, OFF, NOT_FOUND, FINISHED, iso, view, sendProof } from './plan-request-support';

export function adminPlanRequestHandlers(deps: PlanRequestDeps & { db: Database }): Record<string, Handler> {
  const { proofs } = deps;
  const adminView = async (tx: Transaction, row: Row) => {
    const files = await tx.select().from(s.paymentProofs).where(eq(s.paymentProofs.requestId, row.id)).orderBy(asc(s.paymentProofs.createdAt));
    const [store] = await tx.select({ name: s.stores.name }).from(s.stores).where(eq(s.stores.id, row.storeId));
    return {
      ...view(row, files.length), storeId: row.storeId, storeName: store?.name ?? '',
      proofs: files.map((f) => ({ id: f.id, contentType: f.contentType as 'image/jpeg', size: f.size, createdAt: f.createdAt.toISOString() })),
    };
  };
  /** Runs the work, then `after` (the notice to the owner, only when it went through), and only then answers. */
  const answer = async <T>(request: Parameters<Handler>[0], reply: FastifyReply, work: (tx: Transaction, adminId: string) => Promise<Outcome<T>>, after?: () => Promise<void>) => {
    const outcome = await asAdmin({ db: deps.db }, request, reply, work);
    if (reply.sent) return reply;
    if ('refused' in outcome) return fail(reply, outcome.refused.status, outcome.refused.code, outcome.refused.message);
    if (after) await after();
    return reply.status(200).send(outcome.ok);
  };
  const adminAudit = (tx: Transaction, adminId: string, action: string, row: Row | null, requestId: string, result: 'berhasil' | 'ditolak', detail: object, reason?: string) =>
    tx.insert(s.auditLogs).values({
      actorUserId: adminId, actorRole: 'admin_platform', action, category: 'tagihan', result, storeId: row?.storeId ?? null,
      objectType: 'permohonan_paket', objectId: requestId, reason: reason ?? null, detail,
    });
  const tellOwner = async (row: Row, text: (storeName: string) => string, request: Parameters<Handler>[0]) => {
    if (!deps.notify) return;
    try {
      const target = await withContext(deps.db, { userId: adminOf(request) }, async (tx) => {
        const [owner] = await tx.select({ phone: s.users.phone }).from(s.users).where(eq(s.users.id, row.requestedBy));
        const [store] = await tx.select({ name: s.stores.name }).from(s.stores).where(eq(s.stores.id, row.storeId));
        return { phone: owner?.phone, name: store?.name ?? 'toko Anda' };
      });
      if (target.phone) await deps.notify({ to: target.phone, text: text(target.name), storeId: row.storeId });
    } catch {
      request.log.warn({ requestId: row.id }, 'plan request notice was not queued');
    }
  };

  return {
    'GET /v1/admin/plan-requests': async (request, reply) => {
      const { status } = request.query as z.infer<typeof apiSchema.adminPlanRequestQuery>;
      return answer(request, reply, async (tx): Promise<Outcome<unknown>> => {
        const [pending] = await tx.select({ n: count() }).from(s.planRequests).where(eq(s.planRequests.status, 'menunggu_review'));
        const rows = await tx.select().from(s.planRequests).where(status ? eq(s.planRequests.status, status) : sql`${s.planRequests.status} <> 'menunggu_bukti'`)
          // The ones waiting for a look come first, the oldest of them first; then the finished ones, the newest first.
          .orderBy(sql`(${s.planRequests.status} = 'menunggu_review') desc`, sql`case when ${s.planRequests.status} = 'menunggu_review' then ${s.planRequests.createdAt} end asc`, desc(s.planRequests.createdAt)).limit(100);
        const items = [];
        for (const row of rows) items.push(await adminView(tx, row));
        return { ok: { pending: pending!.n, items } };
      });
    },

    'GET /v1/admin/plan-requests/:requestId/proof/:proofId': async (request, reply) => {
      if (!proofs) return fail(reply, 503, ...OFF);
      const { requestId, proofId } = request.params as { requestId: string; proofId: string };
      const row = await withContext(deps.db, { userId: adminOf(request) }, async (tx) => (await tx.select().from(s.paymentProofs)
        .where(and(eq(s.paymentProofs.id, proofId), eq(s.paymentProofs.requestId, requestId))))[0]);
      return sendProof(reply, proofs, row);
    },

    'POST /v1/admin/plan-requests/:requestId/approve': async (request, reply) => {
      const { requestId } = request.params as { requestId: string };
      let approved: { row: Row; planName: string; until: string } | undefined;
      return answer(request, reply, async (tx, adminId): Promise<Outcome<unknown>> => {
        const [peek] = await tx.select().from(s.planRequests).where(eq(s.planRequests.id, requestId));
        if (!peek) {
          await adminAudit(tx, adminId, 'admin.permohonan_disetujui', null, requestId, 'ditolak', { why: 'permohonan_tidak_ada' });
          return { refused: NOT_FOUND };
        }
        // Lock order as in marking an invoice paid: the subscription first, then the request.
        const [current] = await tx.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, peek.storeId)).for('update');
        // Only a request in review can be locked by an admin (the update policy), so the lock is taken when it is one.
        const [row] = peek.status === 'menunggu_review'
          ? await tx.select().from(s.planRequests).where(eq(s.planRequests.id, requestId)).for('update')
          : [peek];
        if (!current) return { refused: NOT_FOUND };
        if (!row) {
          // It was settled by someone else while this waited for the subscription (the update policy then hides the row).
          const [latest] = await tx.select().from(s.planRequests).where(eq(s.planRequests.id, requestId));
          await adminAudit(tx, adminId, 'admin.permohonan_disetujui', latest ?? peek, requestId, 'ditolak', { status: latest?.status, why: 'permohonan_sudah_selesai' });
          return { refused: FINISHED };
        }
        if (row.status !== 'menunggu_review') {
          await adminAudit(tx, adminId, 'admin.permohonan_disetujui', row, requestId, 'ditolak', { status: row.status, why: 'permohonan_sudah_selesai' });
          return { refused: row.status === 'menunggu_bukti' ? { status: 409, code: 'bukti_belum_dikirim', message: 'Pemilik belum mengirim permohonan ini untuk diperiksa.' } : FINISHED };
        }
        const now = deps.now();
        const nowIso = now.toISOString();
        // The period starts when the old one ends (or now): paying early does not lose the days that are left.
        const { rows: [dates] } = await tx.execute<{ start: string; end: string }>(sql`
          select (greatest(${nowIso}::timestamptz, coalesce(${current.currentPeriodEndsAt?.toISOString() ?? null}::timestamptz, ${nowIso}::timestamptz)) at time zone 'UTC')::date::text as start,
                 tambah_periode_tanggal((greatest(${nowIso}::timestamptz, coalesce(${current.currentPeriodEndsAt?.toISOString() ?? null}::timestamptz, ${nowIso}::timestamptz)) at time zone 'UTC')::date, ${row.cycle}::siklus_tagihan)::text as end`);
        const [invoice] = await tx.insert(s.invoices).values({
          storeId: row.storeId, plan: row.plan, cycle: row.cycle, amount: row.amount, status: 'lunas', paidAt: now,
          periodStart: dates!.start, periodEnd: dates!.end, dueDate: dates!.start, manualReference: `bukti:${row.id}`,
        }).onConflictDoNothing({ target: [s.invoices.storeId, s.invoices.periodStart], where: sql`status <> 'batal'` }).returning();
        if (!invoice) {
          await adminAudit(tx, adminId, 'admin.permohonan_disetujui', row, requestId, 'ditolak', { why: 'tagihan_sudah_ada', periodStart: dates!.start });
          return { refused: { status: 409, code: 'tagihan_sudah_ada', message: 'Sudah ada tagihan untuk periode ini. Batalkan dulu tagihan itu, lalu setujui lagi.' } };
        }
        const [updated] = await tx.update(s.subscriptions).set({
          plan: row.plan, cycle: row.cycle, trialEndsAt: null,
          currentPeriodEndsAt: sql`tambah_periode(greatest(${nowIso}::timestamptz, coalesce(${s.subscriptions.currentPeriodEndsAt}, ${nowIso}::timestamptz)), ${row.cycle}::siklus_tagihan)`,
        }).where(eq(s.subscriptions.storeId, row.storeId)).returning();
        const [done] = await tx.update(s.planRequests).set({ status: 'disetujui', reviewedBy: adminId, reviewedAt: now, invoiceId: invoice.id })
          .where(eq(s.planRequests.id, row.id)).returning();
        await adminAudit(tx, adminId, 'admin.permohonan_disetujui', row, requestId, 'berhasil', {
          invoiceId: invoice.id, amount: row.amount,
          before: { plan: current.plan, cycle: current.cycle, trialEndsAt: iso(current.trialEndsAt), periodEndsAt: iso(current.currentPeriodEndsAt) },
          after: { plan: updated!.plan, cycle: updated!.cycle, trialEndsAt: null, periodEndsAt: iso(updated!.currentPeriodEndsAt) },
        });
        approved = { row: done!, planName: PLAN_LABELS[row.plan as keyof typeof PLAN_LABELS], until: new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' }).format(updated!.currentPeriodEndsAt!) };
        return { ok: await adminView(tx, done!) };
      }, async () => {
        if (!approved) return;
        const { row, planName, until } = approved;
        await tellOwner(row, (storeName) => planApprovedMessage({ storeName, planName, until }), request);
      });
    },

    'POST /v1/admin/plan-requests/:requestId/refuse': async (request, reply) => {
      const { requestId } = request.params as { requestId: string };
      const body = request.body as z.infer<typeof apiSchema.planRequestRefuseBody>;
      let refused: Row | undefined;
      return answer(request, reply, async (tx, adminId): Promise<Outcome<unknown>> => {
        const [peek] = await tx.select().from(s.planRequests).where(eq(s.planRequests.id, requestId));
        const [row] = peek?.status === 'menunggu_review'
          ? await tx.select().from(s.planRequests).where(eq(s.planRequests.id, requestId)).for('update')
          : [peek];
        if (!row) {
          // Not there at all, or settled by someone else while this waited for the lock (the update policy then hides the row).
          const [latest] = peek ? await tx.select().from(s.planRequests).where(eq(s.planRequests.id, requestId)) : [];
          await adminAudit(tx, adminId, 'admin.permohonan_ditolak', latest ?? peek ?? null, requestId, 'ditolak',
            { status: latest?.status, why: peek ? 'permohonan_sudah_selesai' : 'permohonan_tidak_ada' }, body.reason);
          return { refused: peek ? FINISHED : NOT_FOUND };
        }
        if (row.status !== 'menunggu_review') {
          await adminAudit(tx, adminId, 'admin.permohonan_ditolak', row, requestId, 'ditolak', { status: row.status, why: 'permohonan_sudah_selesai' }, body.reason);
          return { refused: row.status === 'menunggu_bukti' ? { status: 409, code: 'bukti_belum_dikirim', message: 'Pemilik belum mengirim permohonan ini untuk diperiksa.' } : FINISHED };
        }
        const [done] = await tx.update(s.planRequests).set({ status: 'ditolak', reviewedBy: adminId, reviewedAt: deps.now(), refusalReason: body.reason })
          .where(eq(s.planRequests.id, row.id)).returning();
        await adminAudit(tx, adminId, 'admin.permohonan_ditolak', row, requestId, 'berhasil', { plan: row.plan, cycle: row.cycle, amount: row.amount }, body.reason);
        refused = done!;
        return { ok: await adminView(tx, done!) };
      }, async () => {
        if (!refused) return;
        const row = refused;
        await tellOwner(row, (storeName) => planRefusedMessage({ storeName, reason: body.reason, pageUrl: `${deps.webUrl ?? ''}/pedagang/pengaturan` }), request);
      });
    },
  };
}
