/**
 * W-07a: the admin's read-only views of stores and users. Phone numbers are masked, nothing about a store's money is
 * read (rule 5: that only opens through `akses_support`), and opening a detail is written to the audit log without
 * personal data. The guard lets only platform admins in; row-level security checks again.
 */
import { withContext, schema as s, type Database, type Transaction } from '@bakulanku/db';
import { normalizePhone, type apiSchema } from '@bakulanku/shared';
import { and, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { refusalFor } from '../db-errors';
import type { Handler } from './auth';
import { Refused, fail } from './errors';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A search that looks like a phone number is matched against whole numbers, not parts of a name. */
const PHONE_LIKE = /^\+?[\d\s().-]{6,}$/;
const WORKING_ROLES = ['pemilik', 'karyawan'] as const;
const st = s.stores;
const us = s.users;
const ms = s.memberships;

export interface AdminStoresDeps {
  db: Database;
}

/** "+6281200000012" becomes "0812*****012": the first four and the last three digits are all an admin sees. */
export function maskPhone(phone: string): string {
  const local = phone.startsWith('+62') ? `0${phone.slice(3)}` : phone;
  if (local.length <= 7) return '*'.repeat(local.length);
  return `${local.slice(0, 4)}${'*'.repeat(local.length - 7)}${local.slice(-3)}`;
}

const adminOf = (request: FastifyRequest) => request.session!.user.id;
const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');
const badInput = () => new Refused(400, 'input_tidak_valid', 'Data yang dikirim tidak lengkap atau salah');

function checkCursor(cursor: string | undefined) {
  if (cursor !== undefined && !UUID.test(cursor)) throw badInput();
}

async function asAdmin<T>(deps: AdminStoresDeps, request: FastifyRequest, reply: FastifyReply,
  work: (tx: Transaction, adminId: string) => Promise<T>) {
  try {
    return await withContext(deps.db, { userId: adminOf(request) }, (tx) => work(tx, adminOf(request)));
  } catch (error) {
    if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
    const refusal = refusalFor(error);
    if (refusal) return fail(reply, refusal.status, refusal.code, refusal.message);
    throw error;
  }
}

/** First owner of each store, by store id. */
async function ownersOf(tx: Transaction, storeIds: string[]) {
  if (storeIds.length === 0) return new Map<string, { id: string; name: string; phone: string }>();
  const rows = await tx.select({ storeId: ms.storeId, id: us.id, name: us.name, phone: us.phone })
    .from(ms).innerJoin(us, eq(us.id, ms.userId))
    .where(and(eq(ms.role, 'pemilik'), inArray(ms.storeId, storeIds))).orderBy(ms.createdAt);
  const owners = new Map<string, { id: string; name: string; phone: string }>();
  for (const row of rows) {
    if (!owners.has(row.storeId)) owners.set(row.storeId, { id: row.id, name: row.name, phone: maskPhone(row.phone) });
  }
  return owners;
}

const audit = (tx: Transaction, adminId: string, entry: {
  action: string; objectType: string; objectId: string; storeId?: string;
}) => tx.insert(s.auditLogs).values({
  actorUserId: adminId, actorRole: 'admin_platform', category: 'akun', result: 'berhasil', ...entry,
});

export function adminStoresHandlers(deps: AdminStoresDeps): Record<string, Handler> {
  return {
    'GET /v1/admin/stores': (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.adminStoreQuery>;
      checkCursor(query.cursor);
      const conditions: SQL[] = [];
      if (query.q) {
        if (PHONE_LIKE.test(query.q)) {
          const owned = tx.select({ id: ms.storeId }).from(ms).innerJoin(us, eq(us.id, ms.userId))
            .where(and(eq(ms.role, 'pemilik'), eq(us.phone, normalizePhone(query.q))));
          conditions.push(inArray(st.id, owned));
        } else {
          const pattern = `%${escapeLike(query.q)}%`;
          conditions.push(or(ilike(st.name, pattern), ilike(st.slug, pattern))!);
        }
      }
      if (query.status) conditions.push(eq(st.status, query.status));
      if (query.plan === 'pemula') conditions.push(or(eq(s.subscriptions.plan, 'pemula'), isNull(s.subscriptions.plan))!);
      else if (query.plan) conditions.push(eq(s.subscriptions.plan, query.plan));
      // Newest first. The cursor is the last id seen; its exact timestamp is read in the database.
      if (query.cursor) conditions.push(sql`(${st.createdAt}, ${st.id}) < (select dibuat_pada, id from toko where id = ${query.cursor})`);
      const rows = await tx.select({
        id: st.id, slug: st.slug, name: st.name, marketName: s.markets.name, status: st.status,
        plan: s.subscriptions.plan, createdAt: st.createdAt,
      }).from(st)
        .leftJoin(s.markets, eq(s.markets.id, st.marketId))
        .leftJoin(s.subscriptions, eq(s.subscriptions.storeId, st.id))
        .where(and(...conditions)).orderBy(desc(st.createdAt), desc(st.id)).limit(query.limit + 1);
      const page = rows.slice(0, query.limit);
      const owners = await ownersOf(tx, page.map((row) => row.id));
      const items = page.map((row) => ({
        id: row.id, slug: row.slug, name: row.name, marketName: row.marketName, status: row.status,
        plan: row.plan ?? 'pemula', owner: owners.get(row.id) ?? null, createdAt: row.createdAt.toISOString(),
      }));
      return { items, nextCursor: rows.length > query.limit ? items.at(-1)!.id : null };
    }),

    'GET /v1/admin/stores/:targetStoreId': (request, reply) => asAdmin(deps, request, reply, async (tx, adminId) => {
      const { targetStoreId } = request.params as z.infer<typeof apiSchema.params.adminStoreId>;
      const [store] = await tx.select({
        id: st.id, slug: st.slug, name: st.name, stall: st.stall, marketName: s.markets.name, status: st.status,
        plan: s.subscriptions.plan, trialEndsAt: s.subscriptions.trialEndsAt, acceptsOnlineOrders: st.acceptsOnlineOrders,
        createdAt: st.createdAt,
      }).from(st)
        .leftJoin(s.markets, eq(s.markets.id, st.marketId))
        .leftJoin(s.subscriptions, eq(s.subscriptions.storeId, st.id))
        .where(eq(st.id, targetStoreId));
      if (!store) throw new Refused(404, 'toko_tidak_terdaftar', 'Toko tidak ditemukan.');
      const owner = (await ownersOf(tx, [store.id])).get(store.id) ?? null;
      const [members] = await tx.select({ n: count() }).from(ms)
        .where(and(eq(ms.storeId, store.id), inArray(ms.role, [...WORKING_ROLES])));
      // Row-level security shows an admin only the products the public catalogue shows (active, in an active store).
      const [products] = await tx.select({ n: count() }).from(s.products).where(eq(s.products.storeId, store.id));
      await audit(tx, adminId, { action: 'admin.toko_dibuka', objectType: 'toko', objectId: store.id, storeId: store.id });
      return {
        id: store.id, slug: store.slug, name: store.name, stall: store.stall, marketName: store.marketName,
        status: store.status, plan: store.plan ?? 'pemula', trialEndsAt: store.trialEndsAt?.toISOString() ?? null,
        acceptsOnlineOrders: store.acceptsOnlineOrders, owner, memberCount: members!.n, productCount: products!.n,
        createdAt: store.createdAt.toISOString(),
      };
    }),

    'GET /v1/admin/users': (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.adminUserQuery>;
      checkCursor(query.cursor);
      const conditions: SQL[] = [];
      if (query.q) {
        conditions.push(PHONE_LIKE.test(query.q) ? eq(us.phone, normalizePhone(query.q)) : ilike(us.name, `%${escapeLike(query.q)}%`));
      }
      if (query.cursor) conditions.push(sql`(${us.createdAt}, ${us.id}) < (select dibuat_pada, id from pengguna where id = ${query.cursor})`);
      const rows = await tx.select({
        id: us.id, name: us.name, phone: us.phone, isPlatformAdmin: us.isPlatformAdmin, createdAt: us.createdAt,
      }).from(us).where(and(...conditions)).orderBy(desc(us.createdAt), desc(us.id)).limit(query.limit + 1);
      const page = rows.slice(0, query.limit);
      const counts = page.length === 0 ? [] : await tx.select({ userId: ms.userId, n: count() }).from(ms)
        .where(and(inArray(ms.userId, page.map((row) => row.id)), inArray(ms.role, [...WORKING_ROLES]))).groupBy(ms.userId);
      const storeCount = new Map(counts.map((row) => [row.userId, row.n]));
      const items = page.map((row) => ({
        id: row.id, name: row.name, phone: maskPhone(row.phone), isPlatformAdmin: row.isPlatformAdmin,
        storeCount: storeCount.get(row.id) ?? 0, createdAt: row.createdAt.toISOString(),
      }));
      return { items, nextCursor: rows.length > query.limit ? items.at(-1)!.id : null };
    }),

    'GET /v1/admin/users/:userId': (request, reply) => asAdmin(deps, request, reply, async (tx, adminId) => {
      const { userId } = request.params as z.infer<typeof apiSchema.params.adminUserId>;
      const [user] = await tx.select({
        id: us.id, name: us.name, phone: us.phone, isPlatformAdmin: us.isPlatformAdmin, createdAt: us.createdAt,
      }).from(us).where(eq(us.id, userId));
      if (!user) throw new Refused(404, 'pengguna_tidak_ditemukan', 'Pengguna tidak ditemukan.');
      const memberships = await tx.select({ storeId: st.id, slug: st.slug, storeName: st.name, role: ms.role })
        .from(ms).innerJoin(st, eq(st.id, ms.storeId)).where(eq(ms.userId, user.id)).orderBy(ms.createdAt);
      await audit(tx, adminId, { action: 'admin.pengguna_dibuka', objectType: 'pengguna', objectId: user.id });
      return {
        id: user.id, name: user.name, phone: maskPhone(user.phone), isPlatformAdmin: user.isPlatformAdmin,
        createdAt: user.createdAt.toISOString(), memberships,
      };
    }),
  };
}
