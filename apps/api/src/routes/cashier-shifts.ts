/**
 * RSP-3C: a cashier's shift at the till. One open shift per store. The cashier opens it with the float in the drawer and closes it with
 * the cash counted; the system works out what should be there, and the difference stays on the cashier's name. Closing writes nothing to the
 * cash book: a difference is corrected on purpose, there (append-only).
 *
 * Cash in the drawer = float + cash in - cash out since the shift opened, where a cash book row is cash when its channel is `tunai`, or
 * when it is an expense row (no channel) of an expense paid from the drawer. A transfer or QRIS (in or out) never touches the drawer.
 */
import { schema as s, type Transaction } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type OpenBody = z.infer<typeof apiSchema.shiftOpenBody>;
type CloseBody = z.infer<typeof apiSchema.shiftCloseBody>;
const offsetFrom = (cursor: string | undefined) => (cursor && /^\d{1,9}$/.test(cursor) ? Number(cursor) : 0);

const cashier = alias(s.users, 'cashier');
const closer = alias(s.users, 'closer');
const columns = {
  id: s.cashierShifts.id, cashierId: s.cashierShifts.cashierId, cashierName: cashier.name, status: s.cashierShifts.status,
  openedAt: s.cashierShifts.openedAt, closedAt: s.cashierShifts.closedAt, closedByName: closer.name,
  openingFloat: s.cashierShifts.openingFloat, expectedCash: s.cashierShifts.expectedCash, countedCash: s.cashierShifts.countedCash,
  difference: s.cashierShifts.difference, nonCash: s.cashierShifts.nonCashSummary, note: s.cashierShifts.note,
};
const selectShifts = (tx: Transaction) => tx.select(columns).from(s.cashierShifts)
  .innerJoin(cashier, eq(cashier.id, s.cashierShifts.cashierId))
  .leftJoin(closer, eq(closer.id, s.cashierShifts.closedBy));
type ShiftRow = Awaited<ReturnType<ReturnType<typeof selectShifts>['limit']>>[number];
const view = (row: ShiftRow) => ({ ...row, openedAt: row.openedAt.toISOString(), closedAt: row.closedAt?.toISOString() ?? null });

const shiftById = async (tx: Transaction, storeId: string, shiftId: string) => {
  const [row] = await selectShifts(tx).where(and(eq(s.cashierShifts.storeId, storeId), eq(s.cashierShifts.id, shiftId)));
  return row;
};

/** What moved since the shift opened, worked out by the database in one pass (so the clock is the database's, like the rows' own). */
async function movements(tx: Transaction, storeId: string, shiftId: string) {
  const signed = sql`case k.arah when 'masuk' then k.jumlah else -k.jumlah end`;
  const [row] = (await tx.execute(sql`
    select
      coalesce(sum(case when k.kanal = 'tunai' or (k.kanal is null and e.kanal = 'tunai') then ${signed} end), 0)::bigint as cash,
      coalesce(sum(case when k.kanal = 'qris_di_lapak' then ${signed} end), 0)::bigint as qris,
      coalesce(sum(case when k.kanal = 'transfer' then ${signed} end), 0)::bigint as transfer,
      (select coalesce(sum(case when p.jenis = 'utang' and p.membalik_id is null then p.jumlah
                                when p.jenis = 'bayar' and p.membalik_id is not null then -p.jumlah end), 0)::bigint
         from piutang p, shift_kasir f
        where f.id = ${shiftId} and p.toko_id = ${storeId} and p.dibuat_pada >= f.dibuka_pada and p.dibuat_pada <= now()) as bon
    from kas k
    join shift_kasir f on f.id = ${shiftId} and f.toko_id = k.toko_id
    left join pengeluaran e on e.id = k.pengeluaran_id and e.toko_id = k.toko_id
   where k.toko_id = ${storeId} and k.dibuat_pada >= f.dibuka_pada and k.dibuat_pada <= now()`)).rows as { cash: string; qris: string; transfer: string; bon: string }[];
  return { cash: Number(row!.cash), qris: Number(row!.qris), transfer: Number(row!.transfer), bon: Number(row!.bon) };
}

const AUDIT = { open: 'shift.buka', close: 'shift.tutup' } as const;

export function cashierShiftHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/shifts/current`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { storeId } = context(request).store;
      const [open] = await selectShifts(tx).where(and(eq(s.cashierShifts.storeId, storeId), eq(s.cashierShifts.status, 'buka')));
      if (open) return { shift: view(open), suggestedOpeningFloat: null };
      const [last] = await tx.select({ counted: s.cashierShifts.countedCash }).from(s.cashierShifts)
        .where(and(eq(s.cashierShifts.storeId, storeId), eq(s.cashierShifts.status, 'tutup')))
        .orderBy(desc(s.cashierShifts.closedAt)).limit(1);
      return { shift: null, suggestedOpeningFloat: last?.counted ?? null };
    }),

    [`GET ${M}/shifts`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.shiftListQuery>;
      const offset = offsetFrom(query.cursor);
      const rows = await selectShifts(tx).where(eq(s.cashierShifts.storeId, context(request).store.storeId))
        .orderBy(desc(s.cashierShifts.openedAt), desc(s.cashierShifts.id)).limit(query.limit + 1).offset(offset);
      return { items: rows.slice(0, query.limit).map(view), nextCursor: rows.length > query.limit ? String(offset + query.limit) : null };
    }),

    [`POST ${M}/shifts`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const body = request.body as OpenBody;
      const key = request.headers['idempotency-key'] as string;
      const { store, userId } = context(request);

      // Same key at the same moment: the second waits, then finds the first one's shift.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`shift:${store.storeId}:${key}`}, 0))`);
      const [earlier] = await tx.select({ id: s.cashierShifts.id, cashierId: s.cashierShifts.cashierId, openingFloat: s.cashierShifts.openingFloat })
        .from(s.cashierShifts).where(and(eq(s.cashierShifts.storeId, store.storeId), eq(s.cashierShifts.idempotencyKey, key)));
      if (earlier) {
        if (earlier.cashierId !== userId || earlier.openingFloat !== body.openingFloat) {
          throw new Refused(409, 'kunci_dipakai', 'Permintaan ini sudah dipakai untuk shift lain. Muat ulang lalu coba lagi.');
        }
        reply.status(201);
        return view((await shiftById(tx, store.storeId, earlier.id))!);
      }

      const [already] = await tx.select({ id: s.cashierShifts.id }).from(s.cashierShifts)
        .where(and(eq(s.cashierShifts.storeId, store.storeId), eq(s.cashierShifts.status, 'buka')));
      if (already) throw new Refused(409, 'shift_sudah_buka', 'Masih ada shift yang terbuka di lapak ini. Tutup dulu sebelum membuka yang baru.');

      const [made] = await tx.insert(s.cashierShifts).values({
        storeId: store.storeId, cashierId: userId, openingFloat: body.openingFloat, idempotencyKey: key,
      }).returning({ id: s.cashierShifts.id });
      await tx.insert(s.auditLogs).values({
        actorUserId: userId, actorRole: store.role, action: AUDIT.open, result: 'berhasil', category: 'keuangan', storeId: store.storeId,
        objectType: 'shift_kasir', objectId: made!.id, detail: { openingFloat: body.openingFloat },
      });
      reply.status(201);
      return view((await shiftById(tx, store.storeId, made!.id))!);
    }, { action: AUDIT.open, category: 'keuangan', objectType: 'shift_kasir' }),

    [`POST ${M}/shifts/:shiftId/close`]: (request, reply) => {
      const { shiftId } = request.params as { shiftId: string };
      const body = request.body as CloseBody;
      const { store, userId } = context(request);
      return inStore(deps, request, reply, async (tx) => {
        // Lock the shift so two closes at the same moment cannot both write.
        const [shift] = await tx.select().from(s.cashierShifts)
          .where(and(eq(s.cashierShifts.id, shiftId), eq(s.cashierShifts.storeId, store.storeId))).for('update');
        if (!shift) throw new Refused(404, 'shift_tidak_ada', 'Shift tidak ditemukan.');
        if (shift.status === 'tutup') {
          // A retry of the same close (the answer was lost) gets the same answer; anything else is refused.
          if (shift.closedBy === userId && shift.countedCash === body.countedCash) return view((await shiftById(tx, store.storeId, shiftId))!);
          throw new Refused(409, 'shift_sudah_ditutup', 'Shift ini sudah ditutup dan tidak bisa diubah lagi.');
        }
        if (shift.cashierId !== userId && store.role !== 'pemilik') {
          throw new Refused(403, 'bukan_shiftmu', 'Shift ini dibuka kasir lain. Hanya kasir itu atau pemilik yang boleh menutupnya.');
        }

        const moved = await movements(tx, store.storeId, shiftId);
        const expectedCash = shift.openingFloat + moved.cash;
        const difference = body.countedCash - expectedCash;
        const note = body.note?.trim() || null;
        if (difference !== 0 && !note) {
          throw new Refused(400, 'catatan_wajib', 'Uang di laci tidak sama dengan hitungan sistem. Tulis penyebabnya di catatan.');
        }
        await tx.update(s.cashierShifts).set({
          status: 'tutup', closedAt: sql`now()`, closedBy: userId, expectedCash, countedCash: body.countedCash, difference, note,
          nonCashSummary: { qris: moved.qris, transfer: moved.transfer, bon: moved.bon },
        }).where(eq(s.cashierShifts.id, shiftId));
        await tx.insert(s.auditLogs).values({
          actorUserId: userId, actorRole: store.role, action: AUDIT.close, result: 'berhasil', category: 'keuangan', storeId: store.storeId,
          objectType: 'shift_kasir', objectId: shiftId, reason: note,
          detail: { cashierId: shift.cashierId, openingFloat: shift.openingFloat, expectedCash, countedCash: body.countedCash, difference },
        });
        return view((await shiftById(tx, store.storeId, shiftId))!);
      }, { action: AUDIT.close, category: 'keuangan', objectType: 'shift_kasir', objectId: shiftId });
    },
  };
}
