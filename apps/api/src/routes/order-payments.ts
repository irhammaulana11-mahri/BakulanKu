/**
 * Paying an order up front (PO decision, 12 Des 2026): the buyer pays the store's own QRIS or account and sends proof by the secret
 * link of the order; the store looks at it (see `judgePayment` in merchant-orders.ts). No payment provider is involved and the app
 * never holds money (rule 16). The file is a private file: only the buyer of the order and the store's staff read it.
 */
import { withContext, schema as s, type Database, type DbContext } from '@bakulanku/db';
import { PROOF_MAX_BYTES, paymentProofReceivedMessage, type apiSchema } from '@bakulanku/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { refusalFor } from '../db-errors';
import type { OrderGate } from '../order-gate';
import type { ProofKey, ProofStorage } from '../proof-storage';
import { sniffProofType } from '../proof-storage';
import { hashSessionToken as hashToken } from '../session';
import type { Handler, Services } from './auth';
import { fail, Refused } from './errors';
import { context, inStore, M, type StoreDeps } from './store-scope';

export interface OrderPaymentDeps extends StoreDeps {
  proofs?: ProofStorage;
  notify?: Services['notify'];
  webUrl?: string;
  gate?: OrderGate;
}

const OFF = ['bukti_belum_aktif', 'Bukti bayar belum bisa disimpan di server ini. Hubungi pedagang lewat WhatsApp.'] as const;
const NOT_FOUND = 'Pesanan tidak ditemukan. Buka lagi link pesanan dari WhatsApp.';
const keyOf = (row: { storeId: string; id: string; contentType: string }): ProofKey => ({ storeId: row.storeId, id: row.id, type: row.contentType as ProofKey['type'] });

async function sendProof(reply: FastifyReply, proofs: ProofStorage, row: { storeId: string; id: string; contentType: string } | undefined) {
  const bytes = row ? await proofs.load(keyOf(row)) : null;
  if (!row || !bytes) return fail(reply, 404, 'bukti_tidak_ada', 'Bukti tidak ditemukan.');
  return reply
    .header('content-type', row.contentType)
    .header('content-disposition', 'inline')
    .header('content-security-policy', "default-src 'none'; sandbox")
    .header('x-content-type-options', 'nosniff')
    .header('cache-control', 'private, no-store')
    .send(bytes);
}

export function orderPaymentHandlers(deps: OrderPaymentDeps & { db: Database }): Record<string, Handler> {
  const { proofs, db } = deps;
  const buyer = (request: FastifyRequest): DbContext => {
    const token = request.headers['x-order-token'];
    return { orderTokenHash: typeof token === 'string' ? hashToken(token) : undefined, userId: request.session?.user.id };
  };

  return {
    'POST /v1/orders/:orderId/proof': async (request, reply) => {
      if (!proofs) return fail(reply, 503, ...OFF);
      const { orderId } = request.params as { orderId: string };
      const body = request.body as z.infer<typeof apiSchema.proofBody>;
      const bytes = Buffer.from(body.data, 'base64');
      if (bytes.toString('base64') !== body.data) return fail(reply, 400, 'bukti_tidak_valid', 'Bukti tidak terbaca. Pilih berkas lain.');
      if (bytes.length > PROOF_MAX_BYTES) return fail(reply, 400, 'bukti_terlalu_besar', 'Berkas terlalu besar. Maksimal 5 MB.');
      const type = sniffProofType(bytes);
      if (!type || type !== body.contentType) return fail(reply, 400, 'bukti_tidak_valid', 'Bukti harus berupa foto JPEG, PNG, WebP, atau PDF yang utuh.');

      let saved: ProofKey | undefined;
      let notice: { to: string; text: string; storeId: string } | undefined;
      try {
        const result = await withContext(db, buyer(request), async (tx) => {
          // The same lock as the store's verdict takes, so a proof cannot land on an order that was just accepted, and the file count holds.
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`bukti:${orderId}`}, 0))`);
          const [order] = await tx.select().from(s.orders).where(eq(s.orders.id, orderId));
          if (!order) throw new Refused(404, 'pesanan_tidak_ditemukan', NOT_FOUND);
          if (order.paymentMethod !== 'qris') throw new Refused(409, 'bukan_bayar_di_muka', 'Pesanan ini dibayar saat ambil, jadi tidak perlu bukti bayar.');
          if (order.status !== 'menunggu_bayar') throw new Refused(409, 'tidak_menunggu_bayar', 'Pesanan ini sedang tidak menunggu pembayaran.');
          const [file] = await tx.insert(s.orderProofs).values({ orderId, storeId: order.storeId, contentType: type, size: bytes.length }).returning();
          saved = keyOf(file!);
          await proofs.save(saved, bytes);
          const [store] = await tx.select({ phone: s.stores.phone }).from(s.stores).where(eq(s.stores.id, order.storeId));
          if (store) {
            notice = {
              to: store.phone, storeId: order.storeId,
              text: paymentProofReceivedMessage({
                orderNumber: order.code, buyerName: order.buyerName, total: order.finalTotal,
                orderUrl: deps.webUrl ? new URL(`/pedagang/pesanan/${order.id}`, deps.webUrl).href : undefined,
              }),
            };
          }
          return { proofId: file!.id };
        });
        if (notice && deps.notify) await deps.notify(notice).catch(() => request.log.warn({ orderId }, 'proof notification was not queued'));
        return reply.status(201).send(result);
      } catch (error) {
        if (saved) await proofs.remove(saved);
        if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
        if (JSON.stringify((error as { cause?: { message?: string } }).cause?.message ?? '').includes('too many proof files')) {
          return fail(reply, 409, 'bukti_penuh', 'Bukti sudah banyak. Hubungi pedagang lewat WhatsApp.');
        }
        if ((error as { cause?: { code?: string } }).cause?.code === '42501') {
          return fail(reply, 409, 'tidak_menunggu_bayar', 'Pesanan ini sedang tidak menunggu pembayaran.');
        }
        const refusal = refusalFor(error);
        if (refusal) return fail(reply, refusal.status, refusal.code, refusal.message);
        throw error;
      }
    },

    'GET /v1/orders/:orderId/proof/:proofId': async (request, reply) => {
      if (!proofs) return fail(reply, 503, ...OFF);
      const { orderId, proofId } = request.params as { orderId: string; proofId: string };
      const row = await withContext(db, buyer(request), async (tx) => (await tx.select().from(s.orderProofs)
        .where(and(eq(s.orderProofs.id, proofId), eq(s.orderProofs.orderId, orderId))))[0]);
      return sendProof(reply, proofs, row);
    },

    [`GET ${M}/orders/:orderId/proof/:proofId`]: async (request, reply) => {
      if (!proofs) return fail(reply, 503, ...OFF);
      const { orderId, proofId } = request.params as { orderId: string; proofId: string };
      const row = await inStore(deps, request, reply, async (tx) => (await tx.select().from(s.orderProofs).where(and(
        eq(s.orderProofs.id, proofId), eq(s.orderProofs.orderId, orderId), eq(s.orderProofs.storeId, context(request).store.storeId),
      )))[0]);
      if (reply.sent) return reply;
      return sendProof(reply, proofs, row ?? undefined);
    },
  };
}
