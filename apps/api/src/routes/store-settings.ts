/** T14: whether the stall takes online orders, accepts them by itself, and when it is open. */
import { schema as s, type Transaction } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, type StoreDeps } from './store-scope';

type Body = z.infer<typeof apiSchema.storeSettingsBody>;

async function settingsOf(tx: Transaction, storeId: string) {
  const [settings] = await tx.select({
    acceptsOnlineOrders: s.stores.acceptsOnlineOrders, autoAccept: s.stores.autoAccept, searchable: s.stores.searchable, openingHours: s.stores.openingHours,
  }).from(s.stores).where(eq(s.stores.id, storeId));
  return settings!;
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
  };
}
