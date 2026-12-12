/**
 * Plan requests (PO decision, 12 Des 2026). The owner asks for a paid plan, transfers the money to the platform's account and
 * uploads proof; an admin looks at the proof and approves or refuses. Only an approval changes the plan, and it does so in one
 * transaction: the request is closed, a paid invoice is written, the subscription moves and the audit row is added. A refusal that
 * is audited is returned (not thrown) so its audit row commits. The price is copied from the platform's by the database when the
 * request is made. Nothing is paid in the app (rule 16). Proof is a private file: only the owner of the store and an admin read it.
 */
import { withContext, schema as s, type Database, type Transaction } from '@bakulanku/db';
import { PLAN_LABELS, PROOF_MAX_BYTES, PROOF_MAX_FILES, planApprovedMessage, planRefusedMessage, type apiSchema } from '@bakulanku/shared';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import type { FastifyReply } from 'fastify';
import type { z } from 'zod';
import { adminOf, asAdmin } from './admin-common';
import type { Handler, Services } from './auth';
import { fail } from './errors';
import type { ProofKey, ProofStorage } from '../proof-storage';
import { sniffProofType } from '../proof-storage';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

export interface PlanRequestDeps extends StoreDeps {
  proofs?: ProofStorage;
  notify?: Services['notify'];
  webUrl?: string;
}

type Row = typeof s.planRequests.$inferSelect;
type View = z.infer<typeof apiSchema.planRequest>;
type Refusal = { status: number; code: string; message: string };
type Outcome<T> = { ok: T } | { refused: Refusal };

const OFF = ['bukti_belum_aktif', 'Bukti transfer belum bisa disimpan di server ini. Hubungi pengelola server.'] as const;
const NOT_FOUND: Refusal = { status: 404, code: 'permohonan_tidak_ada', message: 'Permohonan tidak ditemukan.' };
const FINISHED: Refusal = { status: 409, code: 'permohonan_sudah_selesai', message: 'Permohonan ini sudah selesai, jadi tidak bisa diubah lagi.' };
const NO_PROOF_FILE: Refusal = { status: 404, code: 'bukti_tidak_ada', message: 'Bukti tidak ditemukan.' };
const keyOf = (row: { storeId: string; id: string; contentType: string }): ProofKey => ({ storeId: row.storeId, id: row.id, type: row.contentType as ProofKey['type'] });
const iso = (date: Date | null) => date?.toISOString() ?? null;

const view = (row: Row, proofCount: number): View => ({
  id: row.id, plan: row.plan as View['plan'], cycle: row.cycle, amount: row.amount, status: row.status,
  createdAt: row.createdAt.toISOString(), reviewedAt: iso(row.reviewedAt), refusalReason: row.refusalReason, proofCount,
});

const proofCountOf = async (tx: Transaction, requestId: string) =>
  (await tx.select({ n: count() }).from(s.paymentProofs).where(eq(s.paymentProofs.requestId, requestId)))[0]!.n;

async function sendProof(reply: FastifyReply, proofs: ProofStorage, row: { storeId: string; id: string; contentType: string } | undefined) {
  const bytes = row ? await proofs.load(keyOf(row)) : null;
  if (!row || !bytes) return fail(reply, NO_PROOF_FILE.status, NO_PROOF_FILE.code, NO_PROOF_FILE.message);
  // Private and never kept: it is somebody's bank transfer.
  return reply
    .header('content-type', row.contentType)
    .header('content-disposition', 'inline')
    .header('content-security-policy', "default-src 'none'; sandbox")
    .header('x-content-type-options', 'nosniff')
    .header('cache-control', 'private, no-store')
    .send(bytes);
}

export function planRequestHandlers(deps: PlanRequestDeps & { db: Database }): Record<string, Handler> {
  const { proofs } = deps;
  const audit = (tx: Transaction, request: Parameters<Handler>[0], action: string, requestId: string, detail: object, result: 'berhasil' | 'ditolak' = 'berhasil') => {
    const { store, userId } = context(request);
    return tx.insert(s.auditLogs).values({
      actorUserId: userId, actorRole: store.role, action, category: 'tagihan', result, storeId: store.storeId,
      objectType: 'permohonan_paket', objectId: requestId, detail,
    });
  };
  /** The owner's own request of this store, locked: a second tap on the same button waits and then sees the new state. */
  const ownRequest = async (tx: Transaction, request: Parameters<Handler>[0]) => {
    const { store } = context(request);
    if (store.parentStoreId) throw new Refused(409, 'langganan_di_lapak_utama', 'Langganan diatur dari lapak utama Anda.');
    const { requestId } = request.params as { requestId: string };
    const where = and(eq(s.planRequests.id, requestId), eq(s.planRequests.storeId, store.storeId));
    const [seen] = await tx.select().from(s.planRequests).where(where);
    if (!seen) throw new Refused(NOT_FOUND.status, NOT_FOUND.code, NOT_FOUND.message);
    // Only an open request can be locked (the update policy hides the others), and a finished one never opens again.
    if (seen.status !== 'menunggu_bukti' && seen.status !== 'menunggu_review') return seen;
    const [locked] = await tx.select().from(s.planRequests).where(where).for('update');
    return locked ?? (await tx.select().from(s.planRequests).where(where))[0]!;
  };
  const stillOpen = (row: Row) => {
    if (row.status !== 'menunggu_bukti' && row.status !== 'menunggu_review') throw new Refused(FINISHED.status, FINISHED.code, FINISHED.message);
  };

  const merchant: Record<string, Handler> = {
    [`GET ${M}/billing/requests`]: (request, reply) => {
      void reply.header('Cache-Control', 'no-store');
      return inStore(deps, request, reply, async (tx) => {
        const { store } = context(request);
        if (store.parentStoreId) throw new Refused(409, 'langganan_di_lapak_utama', 'Langganan diatur dari lapak utama Anda.');
        const rows = await tx.select().from(s.planRequests).where(eq(s.planRequests.storeId, store.storeId)).orderBy(desc(s.planRequests.createdAt)).limit(24);
        const files = await tx.select().from(s.paymentProofs).where(eq(s.paymentProofs.storeId, store.storeId)).orderBy(asc(s.paymentProofs.createdAt));
        const filesOf = (requestId: string) => files.filter((f) => f.requestId === requestId)
          .map((f) => ({ id: f.id, contentType: f.contentType as 'image/jpeg', size: f.size, createdAt: f.createdAt.toISOString() }));
        const priced = await tx.execute<{ paket: string; siklus: string; harga: string }>(
          sql`select paket, siklus, harga from harga_paket_untuk_toko(${store.storeId}) order by paket, siklus`);
        const { rows: accountRows } = await tx.execute<{ bank: string; nomor_rekening: string; nama_pemilik: string }>(
          sql`select bank, nomor_rekening, nama_pemilik from rekening_platform_untuk_toko(${store.storeId})`);
        const account = accountRows[0];
        return {
          prices: priced.rows.map((r) => ({ plan: r.paket as View['plan'], cycle: r.siklus as View['cycle'], amount: Number(r.harga) })),
          items: rows.map((row) => { const proofs = filesOf(row.id); return { ...view(row, proofs.length), proofs }; }),
          payTo: account ? { bankName: account.bank as never, accountNumber: account.nomor_rekening, accountHolder: account.nama_pemilik } : null,
        };
      });
    },

    [`POST ${M}/billing/requests`]: async (request, reply) => {
      const body = request.body as z.infer<typeof apiSchema.planRequestCreateBody>;
      const result = await inStore(deps, request, reply, async (tx) => {
        const { store, userId } = context(request);
        if (store.parentStoreId) throw new Refused(409, 'langganan_di_lapak_utama', 'Langganan diatur dari lapak utama Anda.');
        const [open] = await tx.select({ id: s.planRequests.id }).from(s.planRequests).where(and(eq(s.planRequests.storeId, store.storeId),
          sql`${s.planRequests.status} in ('menunggu_bukti', 'menunggu_review')`));
        if (open) throw new Refused(409, 'permohonan_terbuka', 'Anda masih punya permohonan paket yang belum selesai. Selesaikan atau batalkan dulu.');
        let row: Row;
        try {
          [row] = await tx.insert(s.planRequests).values({ storeId: store.storeId, plan: body.plan, cycle: body.cycle, requestedBy: userId }).returning() as [Row];
        } catch (error) {
          const text = JSON.stringify((error as { cause?: { message?: string } }).cause?.message ?? '');
          if (text.includes('harga_belum_diatur') || text.includes('harga_gratis')) {
            throw new Refused(409, 'harga_belum_tersedia', 'Harga paket ini belum tersedia. Hubungi admin BakulanKu.');
          }
          throw error;
        }
        await audit(tx, request, 'langganan.permohonan_dibuat', row.id, { plan: row.plan, cycle: row.cycle, amount: row.amount });
        return view(row, 0);
      });
      if (reply.sent) return reply;
      return reply.status(201).send(result);
    },

    [`POST ${M}/billing/requests/:requestId/proof`]: async (request, reply) => {
      if (!proofs) return fail(reply, 503, ...OFF);
      const body = request.body as z.infer<typeof apiSchema.proofBody>;
      const bytes = Buffer.from(body.data, 'base64');
      if (bytes.toString('base64') !== body.data) return fail(reply, 400, 'bukti_tidak_valid', 'Bukti tidak terbaca. Pilih berkas lain.');
      if (bytes.length > PROOF_MAX_BYTES) return fail(reply, 400, 'bukti_terlalu_besar', 'Berkas terlalu besar. Maksimal 5 MB.');
      const type = sniffProofType(bytes);
      if (!type || type !== body.contentType) return fail(reply, 400, 'bukti_tidak_valid', 'Bukti harus berupa foto JPEG, PNG, WebP, atau PDF yang utuh.');

      let saved: ProofKey | undefined;
      let result: unknown;
      try {
        result = await inStore(deps, request, reply, async (tx) => {
          const { store, userId } = context(request);
          const row = await ownRequest(tx, request);
          stillOpen(row);
          if ((await proofCountOf(tx, row.id)) >= PROOF_MAX_FILES) {
            throw new Refused(409, 'bukti_penuh', `Bukti sudah ${PROOF_MAX_FILES} berkas. Kirim permohonan ke admin, atau batalkan lalu buat lagi.`);
          }
          const [file] = await tx.insert(s.paymentProofs).values({
            requestId: row.id, storeId: store.storeId, contentType: type, size: bytes.length, uploadedBy: userId,
          }).returning();
          saved = keyOf(file!);
          await proofs.save(saved, bytes);
          await audit(tx, request, 'langganan.bukti_diunggah', row.id, { size: bytes.length, type });
          return { proofId: file!.id, proofCount: await proofCountOf(tx, row.id) };
        });
      } catch (error) {
        if (saved) await proofs.remove(saved);
        throw error;
      }
      if (reply.sent) {
        if (saved) await proofs.remove(saved);
        return reply;
      }
      return reply.status(201).send(result);
    },

    [`POST ${M}/billing/requests/:requestId/submit`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const row = await ownRequest(tx, request);
      stillOpen(row);
      const n = await proofCountOf(tx, row.id);
      if (n === 0) throw new Refused(409, 'bukti_belum_ada', 'Unggah bukti transfer dulu sebelum mengirim permohonan.');
      if (row.status === 'menunggu_review') return view(row, n);
      const [updated] = await tx.update(s.planRequests).set({ status: 'menunggu_review' }).where(eq(s.planRequests.id, row.id)).returning();
      await audit(tx, request, 'langganan.permohonan_dikirim', row.id, { proofCount: n });
      return view(updated!, n);
    }),

    [`POST ${M}/billing/requests/:requestId/cancel`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const row = await ownRequest(tx, request);
      stillOpen(row);
      const [updated] = await tx.update(s.planRequests).set({ status: 'dibatalkan' }).where(eq(s.planRequests.id, row.id)).returning();
      await audit(tx, request, 'langganan.permohonan_dibatalkan', row.id, { from: row.status });
      return view(updated!, await proofCountOf(tx, row.id));
    }),

    [`GET ${M}/billing/requests/:requestId/proof/:proofId`]: async (request, reply) => {
      if (!proofs) return fail(reply, 503, ...OFF);
      const { requestId, proofId } = request.params as { requestId: string; proofId: string };
      const row = await inStore(deps, request, reply, async (tx) => (await tx.select().from(s.paymentProofs).where(and(
        eq(s.paymentProofs.id, proofId), eq(s.paymentProofs.requestId, requestId), eq(s.paymentProofs.storeId, context(request).store.storeId),
      )))[0]);
      if (reply.sent) return reply;
      return sendProof(reply, proofs, row ?? undefined);
    },
  };

  // ------------------------------------------------------------------------------------------------------------------ admin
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

  const admin: Record<string, Handler> = {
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

  return { ...merchant, ...admin };
}
