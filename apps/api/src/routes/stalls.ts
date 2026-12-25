/**
 * Feature 6: one owner, up to three stalls under one Juragan subscription. A further stall is a store of its own (its data, its
 * link, its employees); only the plan is shared. Adding one is an account-level action: owner only, plan checked, audited.
 */
import { schema as s, withContext, type Transaction } from '@bakulanku/db';
import { apiSchema, isAsleepStall, limitsFor } from '@bakulanku/shared';
import { asc, eq, or, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import type { z } from 'zod';
import type { Handler } from './auth';
import { periodReport } from './cash-book';
import { fail } from './errors';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type StallItem = z.infer<typeof apiSchema.stallItem>;

/** "Warung Bu Sri" becomes "warung-bu-sri-4f2a1c": readable, and unlikely to meet another store's link. */
export function slugFromName(name: string): string {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
  return `${base || 'lapak'}-${randomBytes(3).toString('hex')}`;
}

const ACTION = 'lapak.tambah';

export async function stallsOf(tx: Transaction, mainId: string, plan: Parameters<typeof isAsleepStall>[1], now: Date): Promise<StallItem[]> {
  const rows = await tx.select({ id: s.stores.id, slug: s.stores.slug, name: s.stores.name, parentId: s.stores.parentId }).from(s.stores)
    .where(or(eq(s.stores.id, mainId), eq(s.stores.parentId, mainId)))
    .orderBy(asc(s.stores.createdAt), asc(s.stores.id));
  return rows
    .sort((a, b) => Number(b.id === mainId) - Number(a.id === mainId))
    .map((row) => ({ storeId: row.id, slug: row.slug, name: row.name, isMain: row.id === mainId, asleep: isAsleepStall(row.parentId, plan, now) }));
}

export function stallHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    [`GET ${M}/stalls`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { store } = context(request);
      const mainId = store.parentStoreId ?? store.storeId;
      return { items: await stallsOf(tx, mainId, store, deps.now()), limit: limitsFor(store, deps.now()).stalls };
    }),

    /**
     * The owner's stalls added together. Each stall is read in its own database context (the owner is a member of every one), so the
     * isolation between stores is the same as for one stall: nothing is joined across stores in a query. Sleeping stalls are left out.
     */
    [`GET ${M}/stalls/cash-report`]: async (request, reply) => {
      const query = request.query as z.infer<typeof apiSchema.cashReportQuery>;
      const { store, userId } = context(request);
      const listed = await inStore(deps, request, reply, async (tx, today) => ({
        today, stalls: await stallsOf(tx, store.parentStoreId ?? store.storeId, store, deps.now()),
      }));
      if (reply.sent) return reply;
      const { today, stalls } = listed as { today: string; stalls: StallItem[] };
      const to = query.to ?? today;
      const from = query.from ?? `${to.slice(0, 8)}01`;
      try {
        const rows: z.infer<typeof apiSchema.stallsCashReport>['stalls'] = [];
        for (const stall of stalls.filter((item) => !item.asleep)) {
          const report = await withContext(deps.db, { userId, storeId: stall.storeId }, (tx) => periodReport(tx, stall.storeId, from, to));
          rows.push({ storeId: stall.storeId, name: stall.name, isMain: stall.isMain, moneyIn: report.moneyIn, moneyOut: report.moneyOut, net: report.net });
        }
        const sum = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
        return { from, to, moneyIn: sum((r) => r.moneyIn), moneyOut: sum((r) => r.moneyOut), net: sum((r) => r.net), stalls: rows };
      } catch (error) {
        if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
        throw error;
      }
    },

    [`POST ${M}/stalls`]: async (request, reply) => {
      const body = request.body as z.infer<typeof apiSchema.stallBody>;
      const { store, userId } = context(request);
      const outcome = await inStore(deps, request, reply, async (tx): Promise<StallItem | Refused> => {
        // Refusals are returned so the audit row of the refused attempt commits (rule 4). Nothing else is written before them.
        const refuse = async (status: number, code: string, answer: string) => {
          await tx.insert(s.auditLogs).values({
            actorUserId: userId, actorRole: store.role, action: ACTION, result: 'ditolak', category: 'akun', storeId: store.storeId,
            objectType: 'toko', objectId: store.storeId, detail: { code },
          });
          return new Refused(status, code, answer);
        };
        if (store.parentStoreId) return refuse(409, 'bukan_lapak_utama', 'Lapak baru ditambahkan dari lapak utama Anda.');
        // The main stall's row is the lock: two additions at once count each other.
        const [main] = await tx.select().from(s.stores).where(eq(s.stores.id, store.storeId)).for('update');
        if (main!.status !== 'aktif') return refuse(409, 'lapak_nonaktif', 'Lapak utama Anda sedang dinonaktifkan.');
        const existing = await tx.select({ id: s.stores.id }).from(s.stores).where(eq(s.stores.parentId, store.storeId));
        if (1 + existing.length >= limitsFor(store, deps.now()).stalls) {
          return refuse(409, 'batas_lapak', 'Paket Anda sampai 3 lapak, dan semuanya sudah terpakai.');
        }
        // A listed location, or one the owner typed: the database reuses the same name and city or makes it, in this transaction.
        let marketId: string;
        if ('marketId' in body) {
          const [market] = await tx.select({ id: s.markets.id }).from(s.markets).where(eq(s.markets.id, body.marketId));
          if (!market) return refuse(404, 'pasar_tidak_ada', 'Lokasi tidak ditemukan.');
          marketId = market.id;
        } else {
          const made = await tx.execute(sql`select cari_atau_buat_lokasi_pemilik(${store.storeId}::uuid, ${body.customMarketName}, ${body.customMarketCity}) as id`);
          const madeId = (made.rows[0] as { id: string | null }).id;
          if (!madeId) return refuse(409, 'batas_lokasi', 'Anda sudah menambah 5 lokasi baru. Pilih lokasi dari daftar, atau hubungi admin untuk menambah lokasi lain.');
          marketId = madeId;
        }

        const slug = body.slug ?? slugFromName(body.name);
        const result = await tx.execute(sql`select buat_lapak_tambahan(${store.storeId}::uuid, ${slug}, ${body.name}, ${marketId}::uuid,
          ${body.stall ?? null}, ${body.goodsCategory}, ${body.phone ?? main!.phone}) as id`);
        const newId = (result.rows[0] as { id: string }).id;
        const [created] = await tx.select({ slug: s.stores.slug, name: s.stores.name }).from(s.stores).where(eq(s.stores.id, newId));
        reply.status(201);
        return { storeId: newId, slug: created!.slug, name: created!.name, isMain: false, asleep: false };
      });
      return outcome instanceof Refused ? fail(reply, outcome.status, outcome.code, outcome.answer) : outcome;
    },
  };
}
