/**
 * The admin's backup menu. The history is written by the server scripts (deploy/backup.sh) as the database owner; the app only reads it.
 * "Cadangkan sekarang" adds one request row that deploy/backup-request.sh picks up within a minute. The dump itself never goes through
 * the app: it holds every store's data, so it leaves the server only by hand (rules 5 and 10).
 */
import { schema as s } from '@bakulanku/db';
import { desc, inArray, sql } from 'drizzle-orm';
import { BACKUP_BUSY } from '../db-errors';
import { asAdmin, type AdminDeps } from './admin-common';
import type { Handler } from './auth';
import { fail } from './errors';

const HOUR = 3_600_000;
const STALE_AFTER_HOURS = 36;
const b = s.databaseBackups;

const shown = (row: typeof b.$inferSelect) => ({
  id: row.id, kind: row.kind, status: row.status, requestedAt: row.requestedAt.toISOString(),
  startedAt: row.startedAt?.toISOString() ?? null, finishedAt: row.finishedAt?.toISOString() ?? null,
  sizeBytes: row.sizeBytes, fileName: row.fileName, error: row.error,
});

export function adminBackupHandlers(deps: AdminDeps & { now: () => Date }): Record<string, Handler> {
  return {
    'GET /v1/admin/backups': (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const rows = await tx.select().from(b).orderBy(desc(b.requestedAt)).limit(60);
      const [latest] = await tx.select({ at: sql<Date | null>`max(${b.finishedAt})` }).from(b).where(sql`${b.status} = 'berhasil'`);
      const lastSuccess = latest?.at ? new Date(latest.at) : null;
      return {
        items: rows.map(shown),
        lastSuccessAt: lastSuccess?.toISOString() ?? null,
        stale: !lastSuccess || deps.now().getTime() - lastSuccess.getTime() > STALE_AFTER_HOURS * HOUR,
      };
    }),

    'POST /v1/admin/backups': async (request, reply) => {
      const outcome = await asAdmin(deps, request, reply, async (tx, adminId) => {
        const audit = (result: 'berhasil' | 'ditolak', objectId?: string) => tx.insert(s.auditLogs).values({
          actorUserId: adminId, actorRole: 'admin_platform', action: 'cadangan.diminta', category: 'pengaturan', result,
          objectType: 'cadangan_database', objectId,
        });
        const open = await tx.select({ id: b.id }).from(b).where(inArray(b.status, ['diminta', 'berjalan'])).limit(1);
        if (open.length > 0) {
          await audit('ditolak', open[0]!.id);
          return { busy: true as const };
        }
        const [row] = await tx.insert(b).values({ kind: 'manual', status: 'diminta', requestedBy: adminId, requestedAt: deps.now() }).returning();
        await audit('berhasil', row!.id);
        return { row: shown(row!) };
      });
      if (reply.sent || !outcome || typeof outcome !== 'object') return outcome;
      if ('busy' in outcome) return fail(reply, 409, 'cadangan_berjalan', BACKUP_BUSY);
      return reply.status(201).send(outcome.row);
    },
  };
}
