/**
 * Feature 5: customers who may take goods on credit (bon). The balance is never stored: it is debts minus payments in `piutang`.
 * Debts and payments are appended to `piutang`; a payment also writes a cash-in row (`bayar_bon`) in the same transaction.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema } from '@bakulanku/shared';
import { and, desc, eq, ilike, isNull, sql } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { maskPhone } from './admin-stores';
import type { Handler } from './auth';
import { offsetFrom } from './expenses';
import { fail } from './errors';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type CustomerRow = typeof s.customers.$inferSelect;

const NAME_TAKEN = new Refused(409, 'pelanggan_sudah_ada', 'Sudah ada pelanggan dengan nama itu.');
const NUMBER_TAKEN = new Refused(409, 'nomor_dipakai', 'Nomor itu sudah dipakai pelanggan lain.');
const NOT_FOUND = new Refused(404, 'pelanggan_tidak_ada', 'Pelanggan tidak ditemukan.');

/** What the customer owes now: debts minus payments (a reversal is a row of the other kind). */
const balanceOf = () => sql<number>`coalesce((
  select sum(case r.jenis when 'utang' then r.jumlah else -r.jumlah end) from piutang r where r.toko_id = pelanggan.toko_id and r.pelanggan_id = pelanggan.id), 0)::bigint`.mapWith(Number);

const view = (row: CustomerRow, balance: number) => ({
  id: row.id, name: row.name, phone: row.phone ? maskPhone(row.phone) : null, creditLimit: row.creditLimit,
  remindersOn: row.remindersOn, isActive: row.isActive, balance,
});

async function load(tx: Transaction, storeId: string, customerId: string) {
  const [row] = await tx.select({ customer: s.customers, balance: balanceOf() }).from(s.customers)
    .where(and(eq(s.customers.id, customerId), eq(s.customers.storeId, storeId)));
  return row ? view(row.customer, row.balance) : undefined;
}

const nameTaken = async (tx: Transaction, storeId: string, name: string, exceptId?: string) => {
  const [same] = await tx.select({ id: s.customers.id }).from(s.customers).where(and(
    eq(s.customers.storeId, storeId), sql`lower(trim(${s.customers.name})) = lower(trim(${name}))`,
    ...(exceptId ? [sql`${s.customers.id} <> ${exceptId}`] : [])));
  return Boolean(same);
};
const numberTaken = async (tx: Transaction, storeId: string, phone: string, exceptId?: string) => {
  const [same] = await tx.select({ id: s.customers.id }).from(s.customers).where(and(
    eq(s.customers.storeId, storeId), eq(s.customers.phone, phone), ...(exceptId ? [sql`${s.customers.id} <> ${exceptId}`] : [])));
  return Boolean(same);
};

/** Locks the customer row so two entries at once cannot both pass the limit or the balance check, then returns it with its balance. */
export async function lockCustomer(tx: Transaction, storeId: string, customerId: string) {
  const [row] = await tx.select().from(s.customers)
    .where(and(eq(s.customers.id, customerId), eq(s.customers.storeId, storeId))).for('update');
  if (!row) throw NOT_FOUND;
  const [{ balance }] = await tx.select({ balance: balanceOf() }).from(s.customers).where(eq(s.customers.id, customerId)) as [{ balance: number }];
  return { customer: row, balance };
}

const REVERSE_ACTION = 'bon.batal';

/**
 * A repeat of a request already done: same key at the same moment waits for the first (advisory lock), and the same key with
 * different content is refused. Returns the earlier entry when this is a true repeat.
 */
async function repeatOf(tx: Transaction, storeId: string, key: string, same: { customerId: string; kind: 'utang' | 'bayar'; amount: number; userId: string; note: string | null }) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`bon:${storeId}:${key}`}, 0))`);
  const [earlier] = await tx.select().from(s.receivables).where(and(eq(s.receivables.storeId, storeId), eq(s.receivables.idempotencyKey, key)));
  if (!earlier) return undefined;
  if (earlier.customerId !== same.customerId || earlier.kind !== same.kind || earlier.amount !== same.amount || earlier.recordedBy !== same.userId || earlier.note !== same.note) {
    throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk catatan bon lain. Muat ulang lalu coba lagi.');
  }
  return earlier;
}

/** Refusals are returned, not thrown, so the audit row of the refused attempt commits (rule 4). Nothing else is written before them. */
async function reverseEntry(tx: Transaction, request: FastifyRequest): Promise<ReturnType<typeof view> | Refused> {
  const { customerId, entryId } = request.params as { customerId: string; entryId: string };
  const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
  const { store, userId } = context(request);
  const audit = (result: 'berhasil' | 'ditolak', detail: Record<string, unknown>) => tx.insert(s.auditLogs).values({
    actorUserId: userId, actorRole: store.role, action: REVERSE_ACTION, result, category: 'keuangan', storeId: store.storeId,
    objectType: 'piutang', objectId: entryId, reason, detail,
  });
  const refuse = async (status: number, code: string, answer: string) => {
    await audit('ditolak', { code, customerId });
    return new Refused(status, code, answer);
  };

  const [known] = await tx.select({ id: s.customers.id }).from(s.customers)
    .where(and(eq(s.customers.id, customerId), eq(s.customers.storeId, store.storeId)));
  if (!known) return refuse(404, 'pelanggan_tidak_ada', 'Pelanggan tidak ditemukan.');
  const { balance } = await lockCustomer(tx, store.storeId, customerId);
  const [entry] = await tx.select().from(s.receivables).where(and(
    eq(s.receivables.id, entryId), eq(s.receivables.storeId, store.storeId), eq(s.receivables.customerId, customerId)));
  if (!entry) return refuse(404, 'catatan_tidak_ada', 'Catatan bon tidak ditemukan.');
  if (entry.reversesId) return refuse(409, 'catatan_pembalik', 'Ini sudah catatan pembatalan, tidak bisa dibatalkan lagi.');
  // A sale at the stall also took goods from stock, so it is taken back there and the two never disagree.
  if (entry.orderId) return refuse(409, 'batalkan_lewat_kasir', 'Bon ini dari penjualan Kasir. Batalkan penjualannya lewat Kasir supaya stok ikut kembali.');
  const [already] = await tx.select({ id: s.receivables.id }).from(s.receivables).where(eq(s.receivables.reversesId, entry.id));
  if (already) return refuse(409, 'sudah_dibatalkan', 'Catatan ini sudah dibatalkan.');
  // Undoing a debt that was already paid in part would leave the customer owing less than nothing.
  if (entry.kind === 'utang' && balance - entry.amount < 0) {
    return refuse(409, 'saldo_negatif', 'Bon ini sebagian sudah dibayar. Batalkan pembayarannya dulu.');
  }

  let cashEntryId: string | null = null;
  if (entry.kind === 'bayar') {
    const [cash] = await tx.select().from(s.cashEntries).where(and(
      eq(s.cashEntries.storeId, store.storeId), eq(s.cashEntries.receivableId, entry.id), isNull(s.cashEntries.reversesId)));
    if (!cash) throw new Error(`payment ${entry.id} has no cash entry`);
    // Same lock the cash book takes, so a correction there and a cancellation here cannot cross.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`kas:${cash.id}`}, 0))`);
    const [corrected] = await tx.select({ id: s.cashEntries.id }).from(s.cashEntries).where(eq(s.cashEntries.reversesId, cash.id));
    if (corrected) return refuse(409, 'kas_sudah_dikoreksi', 'Uang masuk dari pembayaran ini sudah dikoreksi di buku kas.');
    const [reversal] = await tx.insert(s.cashEntries).values({
      storeId: store.storeId, direction: 'keluar', amount: cash.amount, source: 'koreksi', reversesId: cash.id,
      description: reason, date: cash.date, recordedBy: userId,
    }).returning({ id: s.cashEntries.id });
    cashEntryId = reversal!.id;
  }
  await tx.insert(s.receivables).values({
    storeId: store.storeId, customerId, kind: entry.kind === 'utang' ? 'bayar' : 'utang', amount: entry.amount,
    reversesId: entry.id, note: reason, recordedBy: userId,
  });
  await audit('berhasil', { customerId, kind: entry.kind, amount: entry.amount, cashEntryId });
  return (await load(tx, store.storeId, customerId))!;
}

export function customerHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/customers`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.customerQuery>;
      const { storeId } = context(request).store;
      const offset = offsetFrom(query.cursor);
      const balance = balanceOf();
      const rows = await tx.select({ customer: s.customers, balance }).from(s.customers)
        .where(and(
          eq(s.customers.storeId, storeId),
          ...(query.includeInactive === 'true' ? [] : [eq(s.customers.isActive, true)]),
          ...(query.q ? [ilike(s.customers.name, `%${query.q.replace(/[\\%_]/g, '\\$&')}%`)] : []),
          ...(query.onlyOwing === 'true' ? [sql`${balance} > 0`] : []),
        ))
        .orderBy(...(query.onlyOwing === 'true' ? [desc(balance)] : []), sql`lower(${s.customers.name})`, s.customers.id)
        .limit(query.limit + 1).offset(offset);
      return {
        items: rows.slice(0, query.limit).map((row) => view(row.customer, row.balance)),
        nextCursor: rows.length > query.limit ? String(offset + query.limit) : null,
      };
    }),

    [`POST ${M}/customers`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const body = request.body as z.infer<typeof apiSchema.customerBody>;
      const { storeId } = context(request).store;
      if (await nameTaken(tx, storeId, body.name)) throw NAME_TAKEN;
      if (body.phone && await numberTaken(tx, storeId, body.phone)) throw NUMBER_TAKEN;
      const [row] = await tx.insert(s.customers).values({
        storeId, name: body.name, phone: body.phone ?? null, creditLimit: body.creditLimit ?? null,
      }).returning();
      reply.status(201);
      return view(row!, 0);
    }),

    [`GET ${M}/customers/:customerId`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { customerId } = request.params as { customerId: string };
      return (await load(tx, context(request).store.storeId, customerId)) ?? (() => { throw NOT_FOUND; })();
    }),

    [`PATCH ${M}/customers/:customerId`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { customerId } = request.params as { customerId: string };
      const body = request.body as z.infer<typeof apiSchema.customerPatchBody>;
      const { storeId } = context(request).store;
      if (body.name && await nameTaken(tx, storeId, body.name, customerId)) throw NAME_TAKEN;
      if (body.phone && await numberTaken(tx, storeId, body.phone, customerId)) throw NUMBER_TAKEN;
      const [row] = await tx.update(s.customers).set({
        ...(body.name !== undefined && { name: body.name }), ...(body.phone !== undefined && { phone: body.phone }),
        ...(body.creditLimit !== undefined && { creditLimit: body.creditLimit }),
        ...(body.remindersOn !== undefined && { remindersOn: body.remindersOn }), ...(body.isActive !== undefined && { isActive: body.isActive }),
      }).where(and(eq(s.customers.id, customerId), eq(s.customers.storeId, storeId))).returning({ id: s.customers.id });
      if (!row) throw NOT_FOUND;
      return (await load(tx, storeId, customerId))!;
    }),

    [`POST ${M}/customers/:customerId/debts`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { customerId } = request.params as { customerId: string };
      const body = request.body as z.infer<typeof apiSchema.debtBody>;
      const { store, userId } = context(request);
      const key = request.headers['idempotency-key'] as string;
      const { customer, balance } = await lockCustomer(tx, store.storeId, customerId);
      const earlier = await repeatOf(tx, store.storeId, key, { customerId, kind: 'utang', amount: body.amount, userId, note: body.note || null });
      if (earlier) { reply.status(201); return (await load(tx, store.storeId, customerId))!; }
      if (!customer.isActive) throw new Refused(409, 'pelanggan_nonaktif', 'Pelanggan ini sudah dinonaktifkan.');
      if (customer.creditLimit !== null && balance + body.amount > customer.creditLimit) {
        throw new Refused(409, 'melebihi_batas_bon', 'Bon ini melewati batas bon pelanggan.');
      }
      await tx.insert(s.receivables).values({
        storeId: store.storeId, customerId, kind: 'utang', amount: body.amount, note: body.note || null, recordedBy: userId, idempotencyKey: key,
      });
      reply.status(201);
      return (await load(tx, store.storeId, customerId))!;
    }),

    [`POST ${M}/customers/:customerId/payments`]: (request, reply) => inStore(deps, request, reply, async (tx, today) => {
      const { customerId } = request.params as { customerId: string };
      const body = request.body as z.infer<typeof apiSchema.paymentBody>;
      const { store, userId } = context(request);
      const key = request.headers['idempotency-key'] as string;
      const { customer, balance } = await lockCustomer(tx, store.storeId, customerId);
      const earlier = await repeatOf(tx, store.storeId, key, { customerId, kind: 'bayar', amount: body.amount, userId, note: body.note || null });
      if (earlier) { reply.status(201); return (await load(tx, store.storeId, customerId))!; }
      if (body.amount > balance) throw new Refused(409, 'melebihi_saldo', 'Pembayaran lebih besar dari sisa bon.');
      const note = body.note || null;
      const [payment] = await tx.insert(s.receivables).values({
        storeId: store.storeId, customerId, kind: 'bayar', amount: body.amount, note, recordedBy: userId, idempotencyKey: key,
      }).returning({ id: s.receivables.id });
      await tx.insert(s.cashEntries).values({
        storeId: store.storeId, receivableId: payment!.id, direction: 'masuk', amount: body.amount, source: 'bayar_bon', description: note ?? `Bayar bon ${customer.name}`,
        date: today, recordedBy: userId,
      });
      reply.status(201);
      return (await load(tx, store.storeId, customerId))!;
    }),

    [`POST ${M}/customers/:customerId/entries/:entryId/reverse`]: async (request, reply) => {
      const outcome = await inStore(deps, request, reply, (tx) => reverseEntry(tx, request));
      return outcome instanceof Refused ? fail(reply, outcome.status, outcome.code, outcome.answer) : outcome;
    },

    [`GET ${M}/customers/:customerId/entries`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { customerId } = request.params as { customerId: string };
      const query = request.query as z.infer<typeof apiSchema.creditEntryQuery>;
      const { storeId } = context(request).store;
      if (!(await load(tx, storeId, customerId))) throw NOT_FOUND;
      const offset = offsetFrom(query.cursor);
      const rows = await tx.select({
        id: s.receivables.id, kind: s.receivables.kind, amount: s.receivables.amount, note: s.receivables.note,
        reversesId: s.receivables.reversesId, orderNumber: s.orders.number, recordedByName: s.users.name, createdAt: s.receivables.createdAt,
      }).from(s.receivables)
        .leftJoin(s.orders, and(eq(s.orders.id, s.receivables.orderId), eq(s.orders.storeId, s.receivables.storeId)))
        .leftJoin(s.users, eq(s.users.id, s.receivables.recordedBy))
        .where(and(eq(s.receivables.storeId, storeId), eq(s.receivables.customerId, customerId)))
        .orderBy(desc(s.receivables.createdAt), desc(s.receivables.id)).limit(query.limit + 1).offset(offset);
      return {
        items: rows.slice(0, query.limit).map((row) => ({
          ...row, orderNumber: row.orderNumber === null ? null : String(row.orderNumber), createdAt: row.createdAt.toISOString(),
        })),
        nextCursor: rows.length > query.limit ? String(offset + query.limit) : null,
      };
    }),
  };
}
