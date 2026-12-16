/**
 * The admin's backup menu. The history is written by the server scripts (deploy/backup.sh) as the database owner; the app only reads it.
 * "Cadangkan sekarang" adds one request row that deploy/backup-request.sh picks up within a minute. The dump itself never goes through
 * the app: it holds every store's data, so it leaves the server only by hand (rules 5 and 10).
 */
import { schema as s } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { BACKUP_BUSY, BACKUP_VERIFY_BUSY, BACKUP_FILE_GONE } from '../db-errors';
import { asAdmin, type AdminDeps } from './admin-common';
import type { Handler } from './auth';
import { fail } from './errors';

const HOUR = 3_600_000;
const MINUTE = 60_000;
const STALE_AFTER_HOURS = 36;
/** The scheduler on the server reports in every minute; this long without a report means scheduled backups are not being made. */
const SCHEDULER_SILENT_MS = 5 * MINUTE;
const WIB_OFFSET_MS = 7 * HOUR;
const b = s.databaseBackups;
const cfg = s.backupSettings;

/** The next moment a backup starts by the schedule: the first of the WIB hours that is still ahead, today or tomorrow. */
export function nextScheduledRun(times: readonly string[], now: Date): Date | null {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  const midnight = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()) - WIB_OFFSET_MS;
  const slots = [...times].sort().flatMap((time) => {
    const [h, m] = time.split(':').map(Number) as [number, number];
    return [0, 1].map((day) => midnight + day * 24 * HOUR + h * HOUR + m * MINUTE);
  });
  const next = slots.filter((slot) => slot > now.getTime()).sort((x, y) => x - y)[0];
  return next === undefined ? null : new Date(next);
}

const shown = (row: typeof b.$inferSelect) => ({
  id: row.id, kind: row.kind, status: row.status, requestedAt: row.requestedAt.toISOString(),
  startedAt: row.startedAt?.toISOString() ?? null, finishedAt: row.finishedAt?.toISOString() ?? null,
  sizeBytes: row.sizeBytes, fileName: row.fileName, error: row.error,
  fileRemoved: row.removedAt !== null,
  verification: row.verifyStatus ? { status: row.verifyStatus, checkedAt: row.verifyAt?.toISOString() ?? null, note: row.verifyNote } : null,
});

const settingsShown = (row: typeof cfg.$inferSelect) => ({
  enabled: row.enabled, times: [...row.times].sort(), keepAllDays: row.keepAllDays, keepDailyDays: row.keepDailyDays,
  keepWeeklyDays: row.keepWeeklyDays, keepLatest: row.keepLatest, changedAt: row.changedAt?.toISOString() ?? null,
});
const choicesOf = (row: ReturnType<typeof settingsShown>) => ({
  enabled: row.enabled, times: row.times, keepAllDays: row.keepAllDays, keepDailyDays: row.keepDailyDays,
  keepWeeklyDays: row.keepWeeklyDays, keepLatest: row.keepLatest,
});

export function adminBackupHandlers(deps: AdminDeps & { now: () => Date }): Record<string, Handler> {
  return {
    'GET /v1/admin/backups': (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const rows = await tx.select().from(b).orderBy(desc(b.requestedAt)).limit(60);
      const [latest] = await tx.select({ at: sql<Date | null>`max(${b.finishedAt})` }).from(b).where(sql`${b.status} = 'berhasil'`);
      const lastSuccess = latest?.at ? new Date(latest.at) : null;
      const [settings] = await tx.select().from(cfg).where(eq(cfg.id, 1));
      const [stored] = await tx.select({ bytes: sql<string>`coalesce(sum(${b.sizeBytes}), 0)` }).from(b)
        .where(sql`${b.status} = 'berhasil' AND ${b.removedAt} IS NULL`);
      const now = deps.now();
      const seen = settings?.schedulerSeenAt ?? null;
      return {
        items: rows.map(shown),
        lastSuccessAt: lastSuccess?.toISOString() ?? null,
        stale: !lastSuccess || now.getTime() - lastSuccess.getTime() > STALE_AFTER_HOURS * HOUR,
        summary: {
          scheduleEnabled: settings?.enabled ?? false,
          nextRunAt: settings?.enabled ? nextScheduledRun(settings.times, now)?.toISOString() ?? null : null,
          storedBytes: Number(stored?.bytes ?? 0),
          diskFreeBytes: settings?.diskFreeBytes ?? null,
          databaseSizeBytes: settings?.databaseSizeBytes ?? null,
          schedulerSeenAt: seen?.toISOString() ?? null,
          schedulerAlive: seen !== null && now.getTime() - seen.getTime() <= SCHEDULER_SILENT_MS,
        },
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

    'GET /v1/admin/backups/settings': (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const [row] = await tx.select().from(cfg).where(eq(cfg.id, 1));
      return settingsShown(row!);
    }),

    'PUT /v1/admin/backups/settings': (request, reply) => asAdmin(deps, request, reply, async (tx, adminId) => {
      const body = request.body as z.infer<typeof apiSchema.backupSettingsBody>;
      const times = [...body.times].sort();
      const [before] = await tx.select().from(cfg).where(eq(cfg.id, 1));
      const [row] = await tx.update(cfg).set({
        enabled: body.enabled, times, keepAllDays: body.keepAllDays, keepDailyDays: body.keepDailyDays,
        keepWeeklyDays: body.keepWeeklyDays, keepLatest: body.keepLatest, changedBy: adminId, changedAt: deps.now(),
      }).where(eq(cfg.id, 1)).returning();
      await tx.insert(s.auditLogs).values({
        actorUserId: adminId, actorRole: 'admin_platform', action: 'cadangan.pengaturan_diubah', category: 'pengaturan', result: 'berhasil',
        objectType: 'pengaturan_cadangan', objectId: '1',
        detail: { sebelum: choicesOf(settingsShown(before!)), sesudah: choicesOf(settingsShown(row!)) },
      });
      return settingsShown(row!);
    }),

    'POST /v1/admin/backups/:backupId/verify': async (request, reply) => {
      const { backupId } = request.params as { backupId: string };
      const outcome = await asAdmin(deps, request, reply, async (tx, adminId) => {
        const audit = (result: 'berhasil' | 'ditolak') => tx.insert(s.auditLogs).values({
          actorUserId: adminId, actorRole: 'admin_platform', action: 'cadangan.verifikasi_diminta', category: 'pengaturan', result,
          objectType: 'cadangan_database', objectId: backupId,
        });
        const [row] = await tx.select().from(b).where(eq(b.id, backupId));
        if (!row) return { missing: true as const };
        if (row.status !== 'berhasil' || row.removedAt !== null) {
          await audit('ditolak');
          return { gone: true as const };
        }
        const open = await tx.select({ id: b.id }).from(b).where(inArray(b.verifyStatus, ['diminta', 'berjalan'])).limit(1);
        if (open.length > 0) {
          await audit('ditolak');
          return { busy: true as const };
        }
        const [asked] = await tx.update(b).set({ verifyStatus: 'diminta', verifyRequestedBy: adminId }).where(eq(b.id, backupId)).returning();
        await audit('berhasil');
        return { row: shown(asked!) };
      });
      if (reply.sent || !outcome || typeof outcome !== 'object') return outcome;
      if ('missing' in outcome) return fail(reply, 404, 'cadangan_tidak_ada', 'Pencadangan tidak ditemukan.');
      if ('gone' in outcome) return fail(reply, 409, 'berkas_tidak_ada', BACKUP_FILE_GONE);
      if ('busy' in outcome) return fail(reply, 409, 'verifikasi_berjalan', BACKUP_VERIFY_BUSY);
      return reply.status(202).send(outcome.row);
    },
  };
}
