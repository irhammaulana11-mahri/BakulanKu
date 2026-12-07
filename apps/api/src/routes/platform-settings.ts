/**
 * T31: platform-wide settings. One row; the database lets only a platform admin change it and audits the change.
 */
import { withContext, schema as s, type Database } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';
import type { Handler } from './auth';

const ADMIN = '/v1/admin/settings';
const p = s.platformSettings;

export interface PlatformSettingsDeps {
  db: Database;
  now: () => Date;
}

const toResponse = (row: typeof p.$inferSelect) =>
  ({ supportPhone: row.supportPhone, updatedAt: row.updatedAt.toISOString() });

export function platformSettingsHandlers(deps: PlatformSettingsDeps): Record<string, Handler> {
  return {
    'GET /v1/support-contact': () => withContext(deps.db, {}, async (tx) => {
      const [row] = await tx.select({ phone: p.supportPhone }).from(p);
      return row!;
    }),

    [`GET ${ADMIN}`]: (request) => withContext(deps.db, { userId: request.session!.user.id }, async (tx) => {
      const [row] = await tx.select().from(p);
      return toResponse(row!);
    }),

    [`PUT ${ADMIN}`]: (request) => {
      const { supportPhone } = request.body as z.infer<typeof apiSchema.platformSettingsBody>;
      const userId = request.session!.user.id;
      return withContext(deps.db, { userId }, async (tx) => {
        const [row] = await tx.update(p).set({ supportPhone, updatedBy: userId, updatedAt: deps.now() }).returning();
        return toResponse(row!);
      });
    },
  };
}
