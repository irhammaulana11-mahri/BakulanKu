/**
 * W-07a: the admin's read-only views of stores and users. Phone numbers are masked, nothing about a store's money is
 * read (rule 5: that only opens through `akses_support`), and opening a detail is written to the audit log without
 * personal data. The guard lets only platform admins in; row-level security checks again.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import { effectivePlan, normalizePhone, storeDeactivatedMessage, storeReactivatedMessage, type apiSchema } from '@bakulanku/shared';
import { and, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import type { OtpDelivery } from '../otp';
import { asAdmin, badInput, escapeLike, type AdminDeps } from './admin-common';
import { Refused } from './errors';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A search that looks like a phone number is matched against whole numbers, not parts of a name. */
const PHONE_LIKE = /^\+?[\d\s().-]{6,}$/;
const WORKING_ROLES = ['pemilik', 'karyawan'] as const;
const st = s.stores;
const us = s.users;
const ms = s.memberships;

export type AdminStoresDeps = AdminDeps & {
  now: () => Date;
  /** Puts a WhatsApp message on the notification queue. */
  notify: (message: OtpDelivery) => Promise<void>;
};

/** "+6281200000012" becomes "0812*****012": the first four and the last three digits are all an admin sees. */
export function maskPhone(phone: string): string {
  const local = phone.startsWith('+62') ? `0${phone.slice(3)}` : phone;
  if (local.length <= 7) return '*'.repeat(local.length);
  return `${local.slice(0, 4)}${'*'.repeat(local.length - 7)}${local.slice(-3)}`;
}

function checkCursor(cursor: string | undefined) {
  if (cursor !== undefined && !UUID.test(cursor)) throw badInput();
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
  action: string; objectType: string; objectId: string; storeId?: string; reason?: string;
}) => tx.insert(s.auditLogs).values({
  actorUserId: adminId, actorRole: 'admin_platform', category: 'akun', result: 'berhasil', ...entry,
});

async function detailOf(tx: Transaction, deps: AdminStoresDeps, targetStoreId: string) {
  const [store] = await tx.select({
    id: st.id, slug: st.slug, name: st.name, stall: st.stall, marketName: s.markets.name, status: st.status,
    deactivatedBy: st.deactivatedBy, deactivationReason: st.deactivationReason,
    plan: s.subscriptions.plan, trialEndsAt: s.subscriptions.trialEndsAt, periodEndsAt: s.subscriptions.currentPeriodEndsAt,
    acceptsOnlineOrders: st.acceptsOnlineOrders, createdAt: st.createdAt,
    deliveryEnabled: st.deliveryEnabled, deliveryRadiusKm: st.deliveryRadiusKm, deliveryFee: st.deliveryFee,
  }).from(st)
    .leftJoin(s.markets, eq(s.markets.id, st.marketId))
    .leftJoin(s.subscriptions, eq(s.subscriptions.storeId, sql`coalesce(${st.parentId}, ${st.id})`))
    .where(eq(st.id, targetStoreId));
  if (!store) throw new Refused(404, 'toko_tidak_terdaftar', 'Toko tidak ditemukan.');
  const owner = (await ownersOf(tx, [store.id])).get(store.id) ?? null;
  const [members] = await tx.select({ n: count() }).from(ms)
    .where(and(eq(ms.storeId, store.id), inArray(ms.role, [...WORKING_ROLES])));
  // Row-level security shows an admin only the products the public catalogue shows (active, in an active store).
  const [products] = await tx.select({ n: count() }).from(s.products).where(eq(s.products.storeId, store.id));
  const rating = (await tx.execute<{ rata: string | null; jumlah: number }>(sql`select * from ringkasan_ulasan_toko(${store.id})`)).rows[0];
  return {
    id: store.id, slug: store.slug, name: store.name, stall: store.stall, marketName: store.marketName,
    status: store.status, deactivatedBy: store.deactivatedBy, deactivationReason: store.deactivationReason,
    plan: store.plan ?? 'pemula', trialEndsAt: store.trialEndsAt?.toISOString() ?? null,
    effectivePlan: effectivePlan({ plan: store.plan ?? 'pemula', trialEndsAt: store.trialEndsAt, periodEndsAt: store.periodEndsAt }, deps.now()),
    periodEndsAt: store.periodEndsAt?.toISOString() ?? null,
    acceptsOnlineOrders: store.acceptsOnlineOrders, owner, memberCount: members!.n, productCount: products!.n,
    rating: { average: rating?.rata != null ? Number(rating.rata) : null, count: rating?.jumlah ?? 0 },
    delivery: { enabled: store.deliveryEnabled, radiusKm: store.deliveryRadiusKm === null ? null : Number(store.deliveryRadiusKm), fee: store.deliveryFee },
    createdAt: store.createdAt.toISOString(),
  };
}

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
        .leftJoin(s.subscriptions, eq(s.subscriptions.storeId, sql`coalesce(${st.parentId}, ${st.id})`))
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
      const detail = await detailOf(tx, deps, targetStoreId);
      await audit(tx, adminId, { action: 'admin.toko_dibuka', objectType: 'toko', objectId: detail.id, storeId: detail.id });
      return detail;
    }),

    'POST /v1/admin/stores/:targetStoreId/status': (request, reply) => asAdmin(deps, request, reply, async (tx, adminId) => {
      const { targetStoreId } = request.params as z.infer<typeof apiSchema.params.adminStoreId>;
      const { status, reason } = request.body as z.infer<typeof apiSchema.storeStatusBody>;
      const [before] = await tx.select({ name: st.name }).from(st).where(eq(st.id, targetStoreId));
      if (!before) throw new Refused(404, 'toko_tidak_terdaftar', 'Toko tidak ditemukan.');
      await tx.execute(sql`select admin_ubah_status_toko(${targetStoreId}::uuid, ${status}::status_toko, ${reason})`);
      await audit(tx, adminId, {
        action: status === 'nonaktif' ? 'toko.dinonaktifkan_admin' : 'toko.diaktifkan_admin',
        objectType: 'toko', objectId: targetStoreId, storeId: targetStoreId, reason,
      });
      const owner = (await ownersOf(tx, [targetStoreId])).get(targetStoreId);
      // `ownersOf` masks the number for the admin's own screen; the queue needs the real one from the user's own row.
      const full = owner && (await tx.select({ phone: us.phone }).from(us).where(eq(us.id, owner.id)))[0];
      if (full) {
        await deps.notify({
          to: full.phone,
          text: status === 'nonaktif'
            ? storeDeactivatedMessage({ storeName: before.name, reason, byAdmin: true })
            : storeReactivatedMessage({ storeName: before.name }),
        });
      }
      return detailOf(tx, deps, targetStoreId);
    }),

    'GET /v1/admin/stores/:targetStoreId/reviews': (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const { targetStoreId } = request.params as z.infer<typeof apiSchema.params.adminStoreId>;
      const query = request.query as z.infer<typeof apiSchema.storeReviewQuery>;
      const offset = Math.max(0, Number(query.cursor ?? 0) || 0);
      // `pesanan` (for the buyer's name and phone) needs active `akses_support` to read as admin under RLS, which
      // moderating a comment should not require; this reads through a narrow SECURITY DEFINER function instead
      // (migration 0051), itself gated on `app_is_staff`/`app_is_admin`.
      const rows = (await tx.execute<{
        id: string; rating: number; komentar: string | null; pesanan_id: string; nama_pembeli: string; no_wa_pembeli: string; dibuat_pada: string;
      }>(sql`select * from ulasan_toko_admin(${targetStoreId}, ${query.limit + 1}, ${offset})`)).rows;
      const page = rows.slice(0, query.limit);
      return {
        items: page.map((r) => ({
          id: r.id, rating: r.rating, comment: r.komentar, buyerName: r.nama_pembeli, buyerPhone: maskPhone(r.no_wa_pembeli),
          orderId: r.pesanan_id, createdAt: new Date(r.dibuat_pada).toISOString(),
        })),
        nextCursor: rows.length > query.limit ? String(offset + query.limit) : null,
      };
    }),

    'DELETE /v1/admin/stores/:targetStoreId/reviews/:reviewId': (request, reply) => asAdmin(deps, request, reply, async (tx, adminId) => {
      const { targetStoreId, reviewId } = request.params as z.infer<typeof apiSchema.params.adminStoreReview>;
      const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
      const deleted = await tx.delete(s.storeReviews)
        .where(and(eq(s.storeReviews.id, reviewId), eq(s.storeReviews.storeId, targetStoreId)))
        .returning({ id: s.storeReviews.id });
      if (deleted.length === 0) throw new Refused(404, 'ulasan_tidak_ditemukan', 'Ulasan tidak ditemukan.');
      await audit(tx, adminId, { action: 'toko.ulasan_dihapus', objectType: 'ulasan_toko', objectId: reviewId, storeId: targetStoreId, reason });
      reply.status(204);
      return null;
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
