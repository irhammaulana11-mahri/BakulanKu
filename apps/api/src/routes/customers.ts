/**
 * Feature 5: customers who may take goods on credit (bon). The balance is never stored: it is debts minus payments in `piutang`.
 * This part holds the customers and their history; recording debts and payments comes next.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { apiSchema } from '@bakulanku/shared';
import { and, desc, eq, ilike, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { maskPhone } from './admin-stores';
import type { Handler } from './auth';
import { offsetFrom } from './expenses';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type CustomerRow = typeof s.customers.$inferSelect;

const NAME_TAKEN = new Refused(409, 'pelanggan_sudah_ada', 'Sudah ada pelanggan dengan nama itu.');
const NUMBER_TAKEN = new Refused(409, 'nomor_dipakai', 'Nomor itu sudah dipakai pelanggan lain.');
const NOT_FOUND = new Refused(404, 'pelanggan_tidak_ada', 'Pelanggan tidak ditemukan.');

/** What the customer owes now: debts minus payments (a reversal is a row of the other kind). */
const balanceOf = () => sql<number>`coalesce((
  select sum(case r.jenis when 'utang' then r.jumlah else -r.jumlah end) from piutang r where r.pelanggan_id = pelanggan.id), 0)::bigint`.mapWith(Number);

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
