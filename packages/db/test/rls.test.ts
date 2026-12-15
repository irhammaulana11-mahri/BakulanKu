import { randomUUID } from 'node:crypto';
import { ORDER_STATUSES, nextStatuses, type OrderStatus } from '@bakulanku/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertRestrictedRole } from '../src/client';
import { withContext, type DbContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: typeof A;
let adminId: string;
let coordinatorId: string;
let marketId: string;

beforeAll(async () => {
  t = await createTestDatabase();
  const db = t.owner.db;
  adminId = (await createUser(db, 'Admin', true)).id;
  coordinatorId = (await createUser(db, 'Koordinator')).id;
  const [market] = await db.insert(s.markets)
    .values({ name: 'Pasar A', city: 'Kota', coordinatorUserId: coordinatorId }).returning();
  marketId = market!.id;
  A = await createStoreWithData(db, 'toko-a', marketId);
  B = await createStoreWithData(db, 'toko-b', marketId);
});
afterAll(async () => t?.drop());

const PRIVATE_TABLES = {
  pesanan: s.orders, item_pesanan: s.orderItems, pembayaran: s.payments, pengeluaran: s.expenses, kas: s.cashEntries,
  piutang: s.receivables, pelanggan: s.customers, rekening_toko: s.storeBankAccounts, qris_toko: s.storeQris, langganan: s.subscriptions, tagihan: s.invoices,
  anggota_toko: s.memberships, audit_log: s.auditLogs, produk_stok: s.productStock, stok_mutasi: s.stockMovements,
  item_pesanan_modal: s.orderItemCosts,
} as const;
const FINANCE = ['pembayaran', 'pengeluaran', 'kas', 'piutang', 'rekening_toko', 'qris_toko'] as const;

/** Raw count of rows of `storeId` visible in a context, with no help from application WHERE clauses. */
async function visible(context: DbContext, table: string, storeId: string): Promise<number> {
  return withContext(t.app.db, context, async (tx) => {
    const result = await tx.execute(sql`select count(*)::int as n from ${sql.identifier(table)} where toko_id = ${storeId}`);
    return result.rows[0]!.n as number;
  });
}

const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};

describe('tenant isolation: merchant A and store B', () => {
  it.each(Object.keys(PRIVATE_TABLES))('A reads own %s', async (table) => {
    expect(await visible({ userId: A.owner.id, storeId: A.storeId }, table, A.storeId)).toBeGreaterThan(0);
  });
  it.each(Object.keys(PRIVATE_TABLES))('A cannot read B %s while working in store A', async (table) => {
    expect(await visible({ userId: A.owner.id, storeId: A.storeId }, table, B.storeId)).toBe(0);
  });
  it.each(Object.keys(PRIVATE_TABLES))('A cannot read B %s even by claiming store B', async (table) => {
    expect(await visible({ userId: A.owner.id, storeId: B.storeId }, table, B.storeId)).toBe(0);
  });
  it.each(Object.keys(PRIVATE_TABLES))('no context reads no %s', async (table) => {
    expect(await visible({}, table, B.storeId)).toBe(0);
  });

  it('A cannot write into B', async () => {
    const forged = { userId: A.owner.id, storeId: B.storeId };
    await rejects(withContext(t.app.db, forged, (tx) => tx.insert(s.expenses)
      .values({ storeId: B.storeId, category: 'lainnya', amount: 1, date: '2026-12-07', recordedBy: A.owner.id })),
    /row-level security/);
    await rejects(withContext(t.app.db, forged, (tx) => tx.insert(s.cashEntries)
      .values({ storeId: B.storeId, direction: 'masuk', amount: 1, source: 'kasir', date: '2026-12-07' })),
    /row-level security/);
    await rejects(withContext(t.app.db, forged, (tx) => tx.insert(s.memberships)
      .values({ userId: A.owner.id, storeId: B.storeId, role: 'pemilik' })), /row-level security/);
    const updated = await withContext(t.app.db, forged, (tx) =>
      tx.update(s.orders).set({ note: 'diubah A' }).where(eq(s.orders.id, B.orderId)).returning());
    expect(updated).toEqual([]);
  });

  it('A cannot point its own rows at B data', async () => {
    await rejects(withContext(t.app.db, { userId: A.owner.id, storeId: A.storeId }, (tx) => tx.insert(s.cashEntries)
      .values({ storeId: A.storeId, direction: 'masuk', amount: 1, source: 'pesanan', orderId: B.orderId, date: '2026-12-07' })),
    /kas_pesanan_fk/);
  });

  it('every table with toko_id has Row-Level Security enabled', async () => {
    const { rows } = await t.owner.pool.query(`
      select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'toko_id'
      where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace and not c.relrowsecurity`);
    expect(rows).toEqual([]);
  });

  it('no table in the public schema is left without Row-Level Security, and the app role cannot touch one that has no policy for it', async () => {
    const open = await t.owner.db.execute(sql`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity order by 1`);
    expect(open.rows).toEqual([]);
    // The webhook table is closed to the app role until payment webhooks are built (W-08).
    await expect(withContext(t.app.db, {}, (tx) => tx.execute(sql`select count(*) from webhook_event`))).rejects.toThrow();
  });

  it('the app connection is restricted and the owner connection is refused', async () => {
    await expect(assertRestrictedRole(t.app.pool)).resolves.toBeUndefined();
    await expect(assertRestrictedRole(t.owner.pool)).rejects.toThrow(/restricted role/);
  });
});

describe('other roles', () => {
  it('a buyer member of store B sees none of its finances', async () => {
    const buyer = await createUser(t.owner.db, 'Pelanggan');
    await t.owner.db.insert(s.memberships).values({ userId: buyer.id, storeId: B.storeId, role: 'pembeli' });
    for (const table of FINANCE) expect(await visible({ userId: buyer.id, storeId: B.storeId }, table, B.storeId)).toBe(0);
  });

  it('the market coordinator sees no store finances or orders', async () => {
    for (const table of [...FINANCE, 'pesanan', 'item_pesanan', 'tagihan', 'produk_stok', 'stok_mutasi', 'item_pesanan_modal'])
      expect(await visible({ userId: coordinatorId, storeId: A.storeId }, table, A.storeId)).toBe(0);
  });

  it('staff see orders but not the bank account', async () => {
    const staff = await createUser(t.owner.db, 'Rudi');
    await t.owner.db.insert(s.memberships).values({ userId: staff.id, storeId: A.storeId, role: 'karyawan' });
    const context = { userId: staff.id, storeId: A.storeId };
    expect(await visible(context, 'pesanan', A.storeId)).toBeGreaterThan(0);
    expect(await visible(context, 'rekening_toko', A.storeId)).toBe(0);
    await rejects(withContext(t.app.db, context, (tx) => tx.insert(s.memberships)
      .values({ userId: coordinatorId, storeId: A.storeId, role: 'karyawan' })), /row-level security/);
  });

  it('admin reads finances only with a logged, unexpired support grant', async () => {
    const context = { userId: adminId };
    for (const table of FINANCE) expect(await visible(context, table, B.storeId)).toBe(0);

    await withContext(t.app.db, context, (tx) => tx.insert(s.supportAccessGrants).values({
      adminUserId: adminId, storeId: B.storeId, ticketNumber: '231', reason: 'Cek selisih kas',
      expiresAt: sql`now() + interval '1 hour'` as unknown as Date,
    }));
    for (const table of FINANCE) expect(await visible(context, table, B.storeId)).toBeGreaterThan(0);
    expect(await visible(context, 'kas', A.storeId)).toBe(0);

    const logs = await t.owner.db.select().from(s.auditLogs).where(eq(s.auditLogs.category, 'akses_support'));
    expect(logs).toMatchObject([{ actorUserId: adminId, storeId: B.storeId, ticketNumber: '231' }]);

    await t.owner.pool.query(`alter table akses_support disable trigger akses_support_tetap`);
    await t.owner.pool.query(`update akses_support set dibuat_pada = now() - interval '2 hours', kedaluwarsa_pada = now() - interval '1 hour'`);
    await t.owner.pool.query(`alter table akses_support enable trigger akses_support_tetap`);
    expect(await visible(context, 'kas', B.storeId)).toBe(0);
  });

  it('a non-admin cannot grant themselves support access', async () => {
    await rejects(withContext(t.app.db, { userId: A.owner.id }, (tx) => tx.insert(s.supportAccessGrants).values({
      adminUserId: A.owner.id, storeId: B.storeId, ticketNumber: '1', reason: 'iseng saja',
      expiresAt: sql`now() + interval '1 hour'` as unknown as Date,
    })), /row-level security/);
  });

  it('nobody can make themselves platform admin', async () => {
    await rejects(withContext(t.app.db, { userId: A.owner.id }, (tx) =>
      tx.update(s.users).set({ isPlatformAdmin: true }).where(eq(s.users.id, A.owner.id))), /permission denied/);
  });

  it('nobody can write an audit entry in someone else’s name', async () => {
    await rejects(withContext(t.app.db, { userId: A.owner.id }, (tx) => tx.insert(s.auditLogs)
      .values({ actorUserId: B.owner.id, actorRole: 'pemilik', action: 'x', category: 'akun' })), /row-level security/);
  });
});

describe('append-only books', () => {
  const asA = () => ({ userId: A.owner.id, storeId: A.storeId });

  it.each(['kas', 'audit_log', 'piutang', 'stok_mutasi'])('the app cannot update or delete %s', async (table) => {
    for (const statement of [`update ${table} set toko_id = toko_id`, `delete from ${table}`])
      await rejects(withContext(t.app.db, asA(), (tx) => tx.execute(sql.raw(statement))), /permission denied/);
  });
  it.each(['kas', 'audit_log', 'piutang', 'stok_mutasi'])('not even the table owner can change %s', async (table) => {
    for (const statement of [`update ${table} set toko_id = toko_id`, `delete from ${table}`, `truncate ${table} cascade`])
      await rejects(t.owner.pool.query(statement), /append-only/);
  });

  it('accepts one exact reversal and nothing else', async () => {
    const reversal = {
      storeId: A.storeId, direction: 'masuk' as const, amount: 5000, source: 'koreksi' as const,
      reversesId: A.cashId, date: '2026-12-07',
    };
    const insert = (values: typeof reversal) => withContext(t.app.db, asA(), (tx) => tx.insert(s.cashEntries).values(values));
    await rejects(insert({ ...reversal, amount: 4000 }), /reversal/);
    await rejects(insert({ ...reversal, direction: 'keluar' as never }), /reversal/);
    await insert(reversal);
    await rejects(insert(reversal), /kas_dibalik_sekali/);
  });

  it('an expense can be voided but not rewritten', async () => {
    await rejects(withContext(t.app.db, asA(), (tx) =>
      tx.update(s.expenses).set({ amount: 1 }).where(eq(s.expenses.id, A.expenseId))), /permission denied/);
    await withContext(t.app.db, asA(), (tx) =>
      tx.update(s.expenses).set({ voidedAt: new Date(), voidedBy: A.owner.id }).where(eq(s.expenses.id, A.expenseId)));
    await rejects(withContext(t.app.db, asA(), (tx) =>
      tx.update(s.expenses).set({ voidedAt: null }).where(eq(s.expenses.id, A.expenseId))), /already voided/);
  });
});

describe('buyer without an account', () => {
  const newOrder = (tokenHash: string, over: Partial<typeof s.orders.$inferInsert> = {}) => ({
    storeId: A.storeId, buyerName: 'Mbak Rina', buyerPhone: '+6281299999999', source: 'web' as const,
    estimatedTotal: 14000, trackingTokenHash: tokenHash, ...over,
  });
  const checkout = async (over: Partial<typeof s.orders.$inferInsert> = {}) => {
    const tokenHash = randomUUID();
    const order = await withContext(t.app.db, { orderTokenHash: tokenHash }, async (tx) => {
      const [row] = await tx.insert(s.orders).values(newOrder(tokenHash, over)).returning();
      await tx.insert(s.orderItems).values({
        orderId: row!.id, storeId: A.storeId, productId: A.productId, productName: 'Tomat', unit: 'kg',
        requestedQuantity: '1', unitPrice: 14000, estimatedSubtotal: 14000,
      });
      return row!;
    });
    return { order, tokenHash };
  };

  it('can order and then sees only that order', async () => {
    const { order, tokenHash } = await checkout();
    const rows = await withContext(t.app.db, { orderTokenHash: tokenHash }, (tx) => tx.select().from(s.orders));
    expect(rows.map((r) => r.id)).toEqual([order.id]);
    for (const table of FINANCE) expect(await visible({ orderTokenHash: tokenHash }, table, A.storeId)).toBe(0);
  });

  it('cannot invent a confirmed order', async () => {
    await rejects(checkout({ status: 'siap_diambil', finalTotal: 1 }), /row-level security/);
    await rejects(checkout({ finalTotal: 1 }), /row-level security/);
  });

  it('cannot order from a store that turned online orders off', async () => {
    await t.owner.db.update(s.stores).set({ acceptsOnlineOrders: false }).where(eq(s.stores.id, A.storeId));
    await rejects(checkout(), /row-level security/);
    await t.owner.db.update(s.stores).set({ acceptsOnlineOrders: true }).where(eq(s.stores.id, A.storeId));
  });

  it('cannot edit the order directly', async () => {
    const { order, tokenHash } = await checkout();
    const updated = await withContext(t.app.db, { orderTokenHash: tokenHash }, (tx) =>
      tx.update(s.orders).set({ note: 'x' }).where(eq(s.orders.id, order.id)).returning());
    expect(updated).toEqual([]);
  });

  it.each(ORDER_STATUSES)('database cancel rule for %s matches the state machine', async (status: OrderStatus) => {
    const { order, tokenHash } = await checkout();
    await t.owner.db.update(s.orders).set({ status, finalTotal: 14000 }).where(eq(s.orders.id, order.id));
    const cancel = withContext(t.app.db, { orderTokenHash: tokenHash }, (tx) =>
      tx.execute(sql`select batalkan_pesanan_pembeli(${order.id}, 'tidak jadi')`));
    if (nextStatuses(status, 'pembeli').includes('dibatalkan')) await cancel;
    else await rejects(cancel, /cannot be cancelled/);
  });

  it('cannot cancel another buyer’s order', async () => {
    const mine = await checkout();
    const theirs = await checkout();
    await rejects(withContext(t.app.db, { orderTokenHash: mine.tokenHash }, (tx) =>
      tx.execute(sql`select batalkan_pesanan_pembeli(${theirs.order.id}, 'x')`)), /not found/);
  });
});

describe('merchant approval', () => {
  const register = async () => {
    const [row] = await t.owner.db.insert(s.merchantRegistrations).values({
      name: 'Yati', phone: '+6281377777751', storeName: 'Sembako Yati', marketId, goodsCategory: 'sembako',
      status: 'menunggu_verifikasi',
    }).returning();
    return row!.id;
  };

  it('only a platform admin can approve, which creates store, owner, trial and audit entry', async () => {
    const id = await register();
    const approve = (userId: string) => withContext(t.app.db, { userId }, (tx) =>
      tx.execute(sql`select setujui_pendaftaran(${id}, 'sembako-yati') as toko_id`));
    await rejects(approve(A.owner.id), /only a platform admin/);

    const storeId = (await approve(adminId)).rows[0]!.toko_id as string;
    const db = t.owner.db;
    const [member] = await db.select().from(s.memberships).where(eq(s.memberships.storeId, storeId));
    const [subscription] = await db.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, storeId));
    const [log] = await db.select().from(s.auditLogs).where(eq(s.auditLogs.storeId, storeId));
    expect(member!.role).toBe('pemilik');
    expect(subscription!.plan).toBe('pemula');
    expect(subscription!.trialEndsAt!.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
    expect(log).toMatchObject({ actorUserId: adminId, action: 'pendaftaran.disetujui' });
    await rejects(approve(adminId), /not awaiting verification/);
  });
});

describe('order status history', () => {
  it('is written by the database on every status change and cannot be forged', async () => {
    const asA = { userId: A.owner.id, storeId: A.storeId };
    await withContext(t.app.db, asA, (tx) =>
      tx.update(s.orders).set({ status: 'konfirmasi_harga', finalTotal: 14000 }).where(eq(s.orders.id, A.orderId)));
    await withContext(t.app.db, asA, (tx) =>
      tx.update(s.orders).set({ note: 'bukan perubahan status' }).where(eq(s.orders.id, A.orderId)));

    const rows = await withContext(t.app.db, asA, (tx) => tx.select().from(s.orderStatusHistory)
      .where(eq(s.orderStatusHistory.orderId, A.orderId)).orderBy(s.orderStatusHistory.id));
    expect(rows.map((r) => r.status)).toEqual(['baru', 'konfirmasi_harga']);
    expect(rows[1]!.changedBy).toBe(A.owner.id);

    expect(await visible({ userId: B.owner.id, storeId: B.storeId }, 'riwayat_pesanan', A.storeId)).toBe(0);
    await rejects(withContext(t.app.db, asA, (tx) => tx.insert(s.orderStatusHistory)
      .values({ orderId: A.orderId, storeId: A.storeId, status: 'selesai' })), /permission denied/);
  });
});
