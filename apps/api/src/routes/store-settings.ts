/** T14: whether the stall takes online orders, accepts them by itself, and when it is open. */
import { schema as s, type Transaction } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { NAME_TAKEN } from '../db-errors';
import { recordAudit } from '../audit';
import { Refused } from './errors';
import { context, inStore, M, type StoreDeps } from './store-scope';

type Body = z.infer<typeof apiSchema.storeSettingsBody>;
type ProfileBody = z.infer<typeof apiSchema.storeProfileBody>;

async function settingsOf(tx: Transaction, storeId: string) {
  const [settings] = await tx.select({
    acceptsOnlineOrders: s.stores.acceptsOnlineOrders, autoAccept: s.stores.autoAccept, searchable: s.stores.searchable, lowStockDigest: s.stores.lowStockDigest, openingHours: s.stores.openingHours,
  }).from(s.stores).where(eq(s.stores.id, storeId));
  return settings!;
}

async function profileOf(tx: Transaction, storeId: string) {
  const [row] = await tx.select({
    id: s.stores.id,
    slug: s.stores.slug,
    name: s.stores.name,
    marketId: s.stores.marketId,
    marketName: s.markets.name,
    marketCity: s.markets.city,
    stall: s.stores.stall,
    goodsCategory: s.stores.goodsCategory,
    latitude: s.stores.latitude,
    longitude: s.stores.longitude,
    phone: s.stores.phone,
    status: s.stores.status,
    deactivatedBy: s.stores.deactivatedBy,
    deactivationReason: s.stores.deactivationReason,
    deliveryEnabled: s.stores.deliveryEnabled,
    deliveryRadiusKm: s.stores.deliveryRadiusKm,
    deliveryFee: s.stores.deliveryFee,
  }).from(s.stores).leftJoin(s.markets, eq(s.markets.id, s.stores.marketId)).where(eq(s.stores.id, storeId));
  const { deliveryEnabled, deliveryRadiusKm, deliveryFee, ...rest } = row!;
  return {
    ...rest,
    latitude: rest.latitude != null ? Number(rest.latitude) : null,
    longitude: rest.longitude != null ? Number(rest.longitude) : null,
    delivery: { enabled: deliveryEnabled, radiusKm: deliveryRadiusKm === null ? null : Number(deliveryRadiusKm), fee: deliveryFee },
  };
}

export function storeSettingsHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/settings`]: (request, reply) => inStore(deps, request, reply, (tx) => settingsOf(tx, context(request).store.storeId)),

    [`PATCH ${M}/settings`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { storeId } = context(request).store;
      const changes = request.body as Body;
      if (Object.values(changes).some((value) => value !== undefined)) {
        await tx.update(s.stores).set(changes).where(eq(s.stores.id, storeId));
      }
      return settingsOf(tx, storeId);
    }),

    [`GET ${M}/profile`]: (request, reply) => inStore(deps, request, reply, (tx) => profileOf(tx, context(request).store.storeId)),

    [`PATCH ${M}/profile`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { store, userId } = context(request);
      const { storeId } = store;
      const body = request.body as ProfileBody;
      // A refused change is written down too, in its own transaction, because this one is rolled back.
      const refuse = async (status: number, code: string, message: string, why: string) => {
        await recordAudit(deps.db, { userId, role: store.role, action: 'toko.profil_diubah', category: 'pengaturan', result: 'ditolak', storeId, objectType: 'toko', objectId: storeId, detail: { reason: why } });
        throw new Refused(status, code, message);
      };
      if (body.marketId !== undefined) {
        const [market] = await tx.select({ id: s.markets.id }).from(s.markets).where(eq(s.markets.id, body.marketId));
        if (!market) return refuse(404, 'pasar_tidak_ada', 'Lokasi tidak ditemukan.', 'pasar_tidak_ada');
      }
      if (body.name !== undefined
        && (await tx.execute<{ taken: boolean }>(sql`select nama_toko_dipakai(${body.name}, ${storeId}) as taken`)).rows[0]?.taken) {
        return refuse(409, 'nama_toko_dipakai', NAME_TAKEN, 'nama_toko_dipakai');
      }
      const before = await profileOf(tx, storeId);
      // A store cannot end up with delivery on and no point on the map.
      if (before.delivery.enabled && (body.latitude === null || body.longitude === null)) {
        return refuse(409, 'nonaktifkan_kirim_dulu', 'Matikan pengiriman dulu sebelum menghapus titik lokasi.', 'nonaktifkan_kirim_dulu');
      }
      if (body.delivery?.enabled === true) {
        const latAfter = body.latitude !== undefined ? body.latitude : before.latitude;
        const lngAfter = body.longitude !== undefined ? body.longitude : before.longitude;
        if (latAfter === null || lngAfter === null) {
          return refuse(409, 'lokasi_toko_belum_diisi', 'Isi titik lokasi lapak dulu sebelum menyalakan pengiriman.', 'lokasi_toko_belum_diisi');
        }
        const bisaBayarDiMuka = (await tx.execute<{ ok: boolean }>(sql`select toko_bisa_bayar_di_muka(${storeId}) as ok`)).rows[0]?.ok === true;
        if (!bisaBayarDiMuka) {
          // Prepayment needs an account to pay into and a store that is vouched for (toko_terpercaya). Say which one is missing:
          // a new store that already filled in its QRIS cannot do anything about the second but wait. (toko.pengaturan is the
          // owner's only, and both account tables are readable by the owner.)
          const [qris] = await tx.select({ id: s.storeQris.storeId }).from(s.storeQris).where(eq(s.storeQris.storeId, storeId));
          const [account] = await tx.select({ id: s.storeBankAccounts.storeId }).from(s.storeBankAccounts).where(eq(s.storeBankAccounts.storeId, storeId));
          const vouched = (await tx.execute<{ ok: boolean }>(sql`select toko_terpercaya(${storeId}) as ok`)).rows[0]?.ok === true;
          if ((qris || account) && !vouched) {
            return refuse(409, 'kirim_tunggu_pesanan_selesai', 'Pengiriman bisa dinyalakan setelah ada satu pesanan online yang selesai di toko Anda.', 'kirim_tunggu_pesanan_selesai');
          }
          return refuse(409, 'bayar_di_muka_belum_diatur', 'Atur QRIS atau rekening toko dulu sebelum menyalakan pengiriman.', 'bayar_di_muka_belum_diatur');
        }
      }
      const patch: Partial<typeof s.stores.$inferInsert> = {};
      if (body.name !== undefined) patch.name = body.name;
      if (body.marketId !== undefined) patch.marketId = body.marketId;
      if (body.stall !== undefined) patch.stall = body.stall;
      if (body.goodsCategory !== undefined) patch.goodsCategory = body.goodsCategory;
      if (body.latitude !== undefined) patch.latitude = body.latitude === null ? null : body.latitude.toFixed(6);
      if (body.longitude !== undefined) patch.longitude = body.longitude === null ? null : body.longitude.toFixed(6);
      if (body.delivery !== undefined) {
        patch.deliveryEnabled = body.delivery.enabled;
        patch.deliveryRadiusKm = body.delivery.radiusKm === null ? null : body.delivery.radiusKm.toFixed(2);
        patch.deliveryFee = body.delivery.fee;
      }
      if (Object.keys(patch).length > 0) {
        await tx.update(s.stores).set(patch).where(eq(s.stores.id, storeId));
      }
      const after = await profileOf(tx, storeId);
      // What changed, old and new, in the same transaction: the name, the stall, the market and the point on the map are how a stall is known.
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      if (before.name !== after.name) changes.name = { from: before.name, to: after.name };
      if (before.stall !== after.stall) changes.stall = { from: before.stall, to: after.stall };
      if (before.marketId !== after.marketId) changes.market = { from: before.marketName, to: after.marketName };
      if (before.goodsCategory !== after.goodsCategory) changes.goodsCategory = { from: before.goodsCategory, to: after.goodsCategory };
      if (before.latitude !== after.latitude || before.longitude !== after.longitude) {
        changes.point = { from: before.latitude === null ? null : [before.latitude, before.longitude], to: after.latitude === null ? null : [after.latitude, after.longitude] };
      }
      if (before.delivery.enabled !== after.delivery.enabled || before.delivery.radiusKm !== after.delivery.radiusKm || before.delivery.fee !== after.delivery.fee) {
        changes.delivery = { from: before.delivery, to: after.delivery };
      }
      if (Object.keys(changes).length > 0) {
        await tx.insert(s.auditLogs).values({
          actorUserId: userId, actorRole: store.role, action: 'toko.profil_diubah', category: 'pengaturan', result: 'berhasil', storeId,
          objectType: 'toko', objectId: storeId, detail: { changes },
        });
      }
      return after;
    }),

    [`POST ${M}/reactivate`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { storeId } = context(request).store;
      await tx.execute(sql`select aktifkan_toko_sendiri(${storeId}::uuid)`);
      return profileOf(tx, storeId);
    }),
  };
}
