import { withContext } from '@bakulanku/db';
import { apiSchema, type OrderStatus } from '@bakulanku/shared';
import { sql } from 'drizzle-orm';
import type { z } from 'zod';
import { hashSessionToken as hashToken } from '../session';
import type { Handler } from './auth';
import { fail } from './errors';
import { OtpRateLimitedError } from '../otp';
import { codeNotSentYet, codeRefused } from './otp-replies';
import { type BuyerOrderDeps, viewOrder } from './buyer-order-support';
import { buyerContext as buyer, ORDER_NOT_FOUND as notFound } from './buyer-order-support';

type FoundRow = {
  id: string; toko_id: string; idempotency_key: string | null; token_lacak_hash: string; kode: string; nama_toko: string; slug_toko: string;
  status: OrderStatus; total: string | number; dibuat_pada: Date | string;
};

/** The running orders and the last 30 days of finished ones of a number, each with its link. The caller has already proven the number. */
async function ordersOfNumber(db: BuyerOrderDeps['db'], gate: BuyerOrderDeps['gate'], phone: string) {
  const rows = await withContext(db, {}, async (tx) => (await tx.execute<FoundRow>(sql`select * from cari_pesanan_nomor(${phone})`)).rows);
  // Each link is made again from the order's key; one that does not match what is stored is not given out.
  return rows.flatMap((row) => {
    const token = row.idempotency_key ? gate.tokenFor(row.toko_id, row.idempotency_key) : null;
    if (!token || hashToken(token) !== row.token_lacak_hash) return [];
    return [{ orderId: row.id, trackingToken: token, code: row.kode, storeName: row.nama_toko, storeSlug: row.slug_toko, status: row.status,
      total: Number(row.total), createdAt: new Date(row.dibuat_pada).toISOString() }];
  });
}

/** Finding an order again (by code and number, or by a WhatsApp code) and reading it. */
export function lookupOrderHandlers({ db, gate, otp }: BuyerOrderDeps): Record<string, Handler> {
  return {
    /**
     * "Lacak pesanan": the code and the number that ordered give back the order's link. The same answer whether the code is
     * wrong, the number is wrong or there is no such order, and a wrong try is counted against the number.
     */
    'POST /v1/orders/lookup': async (request, reply) => {
      const { code, phone } = request.body as z.infer<typeof apiSchema.orderLookupBody>;
      if (!(await gate.tryLookup(phone))) {
        return fail(reply, 429, 'terlalu_sering', 'Terlalu banyak percobaan. Coba lagi satu jam lagi, atau buka link pesanan dari WhatsApp.');
      }
      const found = await withContext(db, {}, async (tx) => (await tx.execute<{ id: string; toko_id: string; idempotency_key: string | null; token_lacak_hash: string }>(
        sql`select * from cari_pesanan_kode(${code}, ${phone})`)).rows[0]);
      // The link is made again from the order's key; a link that does not match what is stored is not given out.
      const token = found?.idempotency_key ? gate.tokenFor(found.toko_id, found.idempotency_key) : null;
      if (!found || !token || hashToken(token) !== found.token_lacak_hash) {
        return fail(reply, 404, 'pesanan_tidak_ditemukan', 'Pesanan tidak ditemukan. Periksa kode dan nomor WhatsApp yang dipakai saat memesan.');
      }
      await gate.lookupWasRight(phone);
      return { orderId: found.id, trackingToken: token };
    },

    // "Cari pesanan saya": the buyer proves the number with a WhatsApp code and gets the orders of that number: the running ones and the finished or
    // cancelled ones of the last 30 days. No session is made. A number with no such order goes through the same limits and answers the same, but is sent nothing.
    'POST /v1/orders/find/request': async (request, reply) => {
      const { phone } = request.body as z.infer<typeof apiSchema.findOrdersBody>;
      const rows = await withContext(db, {}, async (tx) => (await tx.execute(sql`select 1 from cari_pesanan_nomor(${phone}) limit 1`)).rows);
      try {
        return await otp.request('cari_pesanan', phone, { send: rows.length > 0 });
      } catch (error) {
        if (error instanceof OtpRateLimitedError) return codeNotSentYet(reply, error);
        // A queue that is down must not tell a number with orders from one without: the same answer, and the failure only in the log.
        request.log.warn('find-orders code was not queued');
        return otp.answerShape();
      }
    },

    'POST /v1/orders/find/verify': async (request, reply) => {
      const { phone, code } = request.body as z.infer<typeof apiSchema.findOrdersVerifyBody>;
      const check = await otp.verify('cari_pesanan', phone, code);
      if (!check.ok) return codeRefused(reply, check);
      return { orders: await ordersOfNumber(db, gate, phone) };
    },

    // "Pesanan saya": the same list for a buyer who is signed in. The number is the one that signed in with its WhatsApp code, never one taken from the request.
    'GET /v1/me/orders': async (request, reply) => {
      if (!request.session) return fail(reply, 401, 'perlu_masuk', 'Silakan masuk dulu.');
      // The answer holds a link to each order, so no cache, shared or in the browser, may keep it.
      reply.header('cache-control', 'private, no-store');
      return { orders: await ordersOfNumber(db, gate, request.session.user.phone) };
    },

    'GET /v1/orders/:orderId': async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const order = await withContext(db, buyer(request), (tx) => viewOrder(tx, orderId));
      return order ?? fail(reply, 404, 'pesanan_tidak_ditemukan', notFound);
    },
  };
}
