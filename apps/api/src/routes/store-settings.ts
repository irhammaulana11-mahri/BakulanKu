/** T14: whether the stall takes online orders, accepts them by itself, and when it is open. */
import { schema as s, type Transaction } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { fail } from './errors';
import { context, inStore, M, type StoreDeps } from './store-scope';

type Body = z.infer<typeof apiSchema.storeSettingsBody>;
type ProfileBody = z.infer<typeof apiSchema.storeProfileBody>;

async function settingsOf(tx: Transaction, storeId: string) {
  const [settings] = await tx.select({
    acceptsOnlineOrders: s.stores.acceptsOnlineOrders, autoAccept: s.stores.autoAccept, searchable: s.stores.searchable, openingHours: s.stores.openingHours,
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
  }).from(s.stores).leftJoin(s.markets, eq(s.markets.id, s.stores.marketId)).where(eq(s.stores.id, storeId));
  return {
    ...row!,
    latitude: row!.latitude != null ? Number(row!.latitude) : null,
    longitude: row!.longitude != null ? Number(row!.longitude) : null,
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
      const { storeId } = context(request).store;
      const body = request.body as ProfileBody;
      if (body.marketId !== undefined) {
        const [market] = await tx.select({ id: s.markets.id }).from(s.markets).where(eq(s.markets.id, body.marketId));
        if (!market) return fail(reply, 404, 'pasar_tidak_ada', 'Pasar tidak ditemukan.');
      }
      const patch: Partial<typeof s.stores.$inferInsert> = {};
      if (body.name !== undefined) patch.name = body.name;
      if (body.marketId !== undefined) patch.marketId = body.marketId;
      if (body.stall !== undefined) patch.stall = body.stall;
      if (body.goodsCategory !== undefined) patch.goodsCategory = body.goodsCategory;
      if (body.latitude !== undefined) patch.latitude = body.latitude === null ? null : body.latitude.toFixed(6);
      if (body.longitude !== undefined) patch.longitude = body.longitude === null ? null : body.longitude.toFixed(6);
      if (Object.keys(patch).length > 0) {
        await tx.update(s.stores).set(patch).where(eq(s.stores.id, storeId));
      }
      return profileOf(tx, storeId);
    }),
  };
}
