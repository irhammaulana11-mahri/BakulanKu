/** The owner side of a plan request: open it, upload proof, submit, cancel. */
import { schema as s, type Database, type Transaction } from '@bakulanku/db';
import { PROOF_MAX_BYTES, PROOF_MAX_FILES, type apiSchema } from '@bakulanku/shared';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { fail } from './errors';
import type { ProofKey } from '../proof-storage';
import { sniffProofType } from '../proof-storage';
import { context, inStore, M, Refused } from './store-scope';
import { type PlanRequestDeps, type Row, type View, OFF, NOT_FOUND, FINISHED, keyOf, view, proofCountOf, sendProof } from './plan-request-support';

export function merchantPlanRequestHandlers(deps: PlanRequestDeps & { db: Database }): Record<string, Handler> {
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

  return {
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
}
