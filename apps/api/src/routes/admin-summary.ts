/**
 * W-07c: the admin's first page. Counts only, read from tables that row-level security lets an admin read
 * (toko, langganan, pendaftaran_pedagang, pengguna, audit_log). No money of any store and no order count: an admin reads
 * a store's orders only through `akses_support` (rule 5), so a platform-wide order count is not in this view.
 * "Today" is the day in WIB (UTC+7, no daylight saving) at the moment of the request.
 */
import { schema as s } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';
import { and, count, eq, gte, inArray, isNotNull, isNull, lt, min, sql, type SQLWrapper } from 'drizzle-orm';
import { asAdmin, type AdminDeps } from './admin-common';
import type { Handler } from './auth';

const HOUR = 3_600_000;
const WIB_OFFSET = 7 * HOUR;
const WEEK = 7 * 24 * HOUR;

/** Midnight WIB at or before `now`, as an instant. */
export function startOfDayWib(now: Date): Date {
  const wib = new Date(now.getTime() + WIB_OFFSET);
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()) - WIB_OFFSET);
}

function wibDateIso(instant: Date): string {
  const wib = new Date(instant.getTime() + WIB_OFFSET);
  return wib.toISOString().slice(0, 10);
}

export type WaHealth = NonNullable<z.infer<typeof apiSchema.adminSummary>['whatsapp']>;

export function adminSummaryHandlers(deps: AdminDeps & { now: () => Date; waHealth?: (now: Date) => Promise<WaHealth>; waFailures?: () => Promise<{ at: number; kind: string | null; storeId: string | null; reason: string }[]> }): Record<string, Handler> {
  return {
    'GET /v1/admin/whatsapp-failures': (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const seen = (await deps.waFailures?.().catch(() => [])) ?? [];
      const ids = [...new Set(seen.flatMap((f) => (f.storeId ? [f.storeId] : [])))];
      const names = ids.length ? await tx.select({ id: s.stores.id, name: s.stores.name }).from(s.stores).where(inArray(s.stores.id, ids)) : [];
      return {
        items: seen.map((f) => ({
          at: new Date(f.at).toISOString(), kind: f.kind, reason: f.reason, storeName: names.find((n) => n.id === f.storeId)?.name ?? null,
        })),
      };
    }),

    'GET /v1/admin/summary': (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const now = deps.now();
      const dayStart = startOfDayWib(now);
      const dayEnd = new Date(dayStart.getTime() + 24 * HOUR);
      const seriesStart = new Date(dayStart.getTime() - 6 * 24 * HOUR);
      const soon = new Date(now.getTime() + WEEK);
      const rg = s.merchantRegistrations;
      const today = (column: SQLWrapper) => and(gte(column, dayStart), lt(column, dayEnd));

      // One query for both counts, so active and inactive always add up to the total.
      const byStatus = await tx.select({ status: s.stores.status, total: count() }).from(s.stores).groupBy(s.stores.status);
      const plans = await tx.select({ plan: s.subscriptions.plan, total: count() }).from(s.stores)
        .leftJoin(s.subscriptions, eq(s.subscriptions.storeId, s.stores.id)).where(isNull(s.stores.parentId)).groupBy(s.subscriptions.plan);
      const [trials] = await tx.select({ total: count() }).from(s.subscriptions)
        .where(and(isNotNull(s.subscriptions.trialEndsAt), gte(s.subscriptions.trialEndsAt, now), lt(s.subscriptions.trialEndsAt, soon)));

      const [waiting] = await tx.select({ total: count(), oldest: min(rg.createdAt) }).from(rg)
        .where(eq(rg.status, 'menunggu_verifikasi'));
      const [waitingForCode] = await tx.select({ total: count() }).from(rg).where(eq(rg.status, 'menunggu_otp'));
      const decided = await tx.select({ status: rg.status, total: count() }).from(rg)
        .where(today(rg.processedAt)).groupBy(rg.status);
      const [received] = await tx.select({ total: count() }).from(rg).where(today(rg.createdAt));
      const [users] = await tx.select({ total: count() }).from(s.users);
      const [refused] = await tx.select({ total: count() }).from(s.auditLogs)
        .where(and(eq(s.auditLogs.result, 'ditolak'), today(s.auditLogs.at)));
      const dailyRows = await tx.execute<{ day: string; transactions: number; active_stores: number }>(
        sql`SELECT day, transactions, active_stores FROM admin_daily_platform_activity(${seriesStart}, ${dayEnd})`,
      );
      const byDay = new Map(dailyRows.rows.map((row) => [row.day, row]));
      const dailyActivity = Array.from({ length: 7 }, (_, index) => {
        const dayIso = wibDateIso(new Date(seriesStart.getTime() + index * 24 * HOUR));
        const row = byDay.get(dayIso);
        return {
          date: dayIso,
          transactions: Number(row?.transactions ?? 0),
          activeStores: Number(row?.active_stores ?? 0),
        };
      });

      const planCount = (plan: 'pemula' | 'pedagang' | 'juragan') =>
        plans.filter((row) => (row.plan ?? 'pemula') === plan).reduce((sum, row) => sum + row.total, 0);
      const decidedAs = (status: 'disetujui' | 'ditolak') => decided.find((row) => row.status === status)?.total ?? 0;
      const active = byStatus.find((row) => row.status === 'aktif')?.total ?? 0;
      const total = byStatus.reduce((sum, row) => sum + row.total, 0);
      return {
        generatedAt: now.toISOString(),
        timezone: 'Asia/Jakarta' as const,
        stores: {
          total, active, inactive: total - active,
          byPlan: { pemula: planCount('pemula'), pedagang: planCount('pedagang'), juragan: planCount('juragan') },
          trialsEndingIn7Days: trials!.total,
        },
        registrations: {
          waiting: waiting!.total,
          waitingForCode: waitingForCode!.total,
          oldestWaitingAt: waiting!.oldest ? new Date(waiting!.oldest).toISOString() : null,
          decidedToday: { approved: decidedAs('disetujui'), rejected: decidedAs('ditolak') },
          receivedToday: received!.total,
        },
        users: { total: users!.total },
        audit: { refusedToday: refused!.total },
        whatsapp: await deps.waHealth?.(now).catch(() => null) ?? null,
        dailyActivity,
      };
    }),
  };
}
