import { schema as s } from '@bakulanku/db';
import { apiSchema } from '@bakulanku/shared';
import { and, asc, eq, max } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused } from './store-scope';
import { type CatalogDeps } from './catalog-support';

/** Product categories. */
export function categoryHandlers(deps: CatalogDeps): Record<string, Handler> {
  return {
    [`GET ${M}/categories`]: (request, reply) => inStore(deps, request, reply, async (tx) => ({
      items: (await tx.select().from(s.categories).where(eq(s.categories.storeId, context(request).store.storeId))
        .orderBy(asc(s.categories.sortOrder), asc(s.categories.name)))
        .map((c) => ({ id: c.id, name: c.name, sortOrder: c.sortOrder, isTobacco: c.tobacco })),
    })),

    [`POST ${M}/categories`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { name } = request.body as z.infer<typeof apiSchema.categoryBody>;
      const storeId = context(request).store.storeId;
      const [last] = await tx.select({ n: max(s.categories.sortOrder) }).from(s.categories).where(eq(s.categories.storeId, storeId));
      const [row] = await tx.insert(s.categories).values({ storeId, name, sortOrder: (last?.n ?? 0) + 1 }).returning();
      reply.status(201);
      return { id: row!.id, name: row!.name, sortOrder: row!.sortOrder, isTobacco: row!.tobacco };
    }),

    [`PATCH ${M}/categories/:categoryId`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { categoryId } = request.params as { categoryId: string };
      const body = request.body as z.infer<typeof apiSchema.categoryPatchBody>;
      const storeId = context(request).store.storeId;
      const where = and(eq(s.categories.id, categoryId), eq(s.categories.storeId, storeId));
      const [row] = Object.keys(body).length > 0
        ? await tx.update(s.categories).set(body).where(where).returning()
        : await tx.select().from(s.categories).where(where);
      if (!row) throw new Refused(404, 'kategori_tidak_ada', 'Kategori tidak ditemukan.');
      return { id: row.id, name: row.name, sortOrder: row.sortOrder, isTobacco: row.tobacco };
    }),
  };
}
