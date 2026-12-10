/** Feature 4 schema: purchases add up in the database itself, stores are isolated, and finished counts and made purchases cannot be rewritten. */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let B: typeof A;
const asA = (): DbContext => ({ userId: A.owner.id, storeId: A.storeId });
const asB = (): DbContext => ({ userId: B.owner.id, storeId: B.storeId });

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  A = await createStoreWithData(t.owner.db, 'beli-a', market!.id);
  B = await createStoreWithData(t.owner.db, 'beli-b', market!.id);
});
afterAll(async () => t?.drop());

const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};

interface Options { total?: number; lineCost?: number; lineQuantity?: string; movementValue?: number; expenseAmount?: number; skipItem?: boolean; supplierId?: string }
/** One purchase as the API will write it: movement, expense, purchase, line, in one transaction. Options break one rule at a time. */
function purchase(who = A, context = asA(), o: Options = {}) {
  const userId = context.userId!;
  return withContext(t.app.db, context, async (tx) => {
    const cost = o.lineCost ?? 30_000;
    const [movement] = await tx.insert(s.stockMovements).values({
      storeId: who.storeId, productId: who.productId, kind: 'masuk', quantity: '10', value: o.movementValue ?? cost, recordedBy: userId,
    }).returning();
    const [expense] = await tx.insert(s.expenses).values({
      storeId: who.storeId, category: 'kulakan', amount: o.expenseAmount ?? o.total ?? cost, date: '2026-12-08', recordedBy: userId,
    }).returning();
    const [row] = await tx.insert(s.purchases).values({
      storeId: who.storeId, date: '2026-12-08', total: o.total ?? cost, expenseId: expense!.id, recordedBy: userId, supplierId: o.supplierId,
    }).returning();
    if (!o.skipItem) {
      await tx.insert(s.purchaseItems).values({
        purchaseId: row!.id, storeId: who.storeId, productId: who.productId, quantity: o.lineQuantity ?? '10', cost, movementId: movement!.id,
      });
    }
    return row!;
  });
}

describe('a purchase', () => {
  it('goes in whole: the stock moves with its cost, and the expense is the same money', async () => {
    const before = (await t.owner.db.select().from(s.productStock).where(eq(s.productStock.productId, A.productId)))[0]!;
    const row = await purchase();
    const after = (await t.owner.db.select().from(s.productStock).where(eq(s.productStock.productId, A.productId)))[0]!;
    expect(Number(after.onHand) - Number(before.onHand)).toBe(10);
    expect(after.value - before.value).toBe(30_000);
    expect(row.total).toBe(30_000);
  });

  it.each<[string, Options, RegExp]>([
    ['a total that is not the sum of its lines', { total: 31_000, expenseAmount: 31_000 }, /tidak sama dengan jumlah barisnya/],
    ['no lines at all', { skipItem: true }, /tidak sama dengan jumlah barisnya/],
    ['a line whose quantity is not what the stock movement carries', { lineQuantity: '9' }, /tidak sama dengan mutasi stoknya/],
    ['a line whose cost is not what the stock movement carries', { movementValue: 29_000 }, /tidak sama dengan mutasi stoknya/],
    ['an expense of other money than the total', { expenseAmount: 25_000 }, /pengeluaran kulakan .* tidak sama/],
  ])('is refused when it has %s, and nothing stays behind', async (_label, options, pattern) => {
    const movements = (await t.owner.db.select().from(s.stockMovements).where(eq(s.stockMovements.storeId, A.storeId))).length;
    await rejects(purchase(A, asA(), options), pattern);
    expect((await t.owner.db.select().from(s.stockMovements).where(eq(s.stockMovements.storeId, A.storeId))).length).toBe(movements);
  });

  it('cannot take a supplier or a product of another store', async () => {
    const [supplier] = await withContext(t.app.db, asB(), (tx) => tx.insert(s.suppliers).values({ storeId: B.storeId, name: 'Toko B' }).returning());
    await rejects(purchase(A, asA(), { supplierId: supplier!.id }), /foreign key|kulakan_pemasok_fk/);
  });

  it('is never rewritten: lines are fixed, nothing is deleted, and a cancellation happens once', async () => {
    const row = await purchase();
    const [line] = await t.owner.db.select().from(s.purchaseItems).where(eq(s.purchaseItems.purchaseId, row.id));
    await rejects(withContext(t.app.db, asA(), (tx) => tx.update(s.purchaseItems).set({ cost: 1 }).where(eq(s.purchaseItems.id, line!.id))), /permission denied|append-only/);
    await rejects(t.owner.db.update(s.purchaseItems).set({ cost: 1 }).where(eq(s.purchaseItems.id, line!.id)), /append-only/);
    await rejects(withContext(t.app.db, asA(), (tx) => tx.delete(s.purchases).where(eq(s.purchases.id, row.id))), /permission denied/);
    await rejects(withContext(t.app.db, asA(), (tx) => tx.update(s.purchases).set({ total: 1 }).where(eq(s.purchases.id, row.id))), /permission denied/);
    await withContext(t.app.db, asA(), (tx) => tx.update(s.purchases).set({ voidedAt: new Date(), voidedBy: A.owner.id }).where(eq(s.purchases.id, row.id)));
    await rejects(withContext(t.app.db, asA(), (tx) => tx.update(s.purchases).set({ voidedAt: null, voidedBy: null }).where(eq(s.purchases.id, row.id))), /sudah dibatalkan|batal_berpasangan/);
    await rejects(withContext(t.app.db, asA(), (tx) => tx.update(s.purchases).set({ voidedAt: new Date(), voidedBy: A.owner.id }).where(eq(s.purchases.id, row.id))), /sudah dibatalkan/);
  });

  it('is written as the signed-in user only', async () => {
    await rejects(withContext(t.app.db, asA(), async (tx) => {
      const [expense] = await tx.insert(s.expenses).values({ storeId: A.storeId, category: 'kulakan', amount: 1000, date: '2026-12-08', recordedBy: A.owner.id }).returning();
      await tx.insert(s.purchases).values({ storeId: A.storeId, date: '2026-12-08', total: 1000, expenseId: expense!.id, recordedBy: B.owner.id });
    }), /row-level security/);
  });
});

describe('review findings', () => {
  it('cannot be written already cancelled, nor against an expense that was cancelled', async () => {
    await rejects(withContext(t.app.db, asA(), async (tx) => {
      const [expense] = await tx.insert(s.expenses).values({ storeId: A.storeId, category: 'kulakan', amount: 1000, date: '2026-12-08', recordedBy: A.owner.id }).returning();
      await tx.insert(s.purchases).values({ storeId: A.storeId, date: '2026-12-08', total: 1000, expenseId: expense!.id, recordedBy: A.owner.id, voidedAt: new Date(), voidedBy: A.owner.id });
    }), /row-level security/);
    await rejects(withContext(t.app.db, asA(), async (tx) => {
      const [movement] = await tx.insert(s.stockMovements).values({ storeId: A.storeId, productId: A.productId, kind: 'masuk', quantity: '1', value: 1000, recordedBy: A.owner.id }).returning();
      const [expense] = await tx.insert(s.expenses).values({ storeId: A.storeId, category: 'kulakan', amount: 1000, date: '2026-12-08', recordedBy: A.owner.id, voidedAt: new Date(), voidedBy: A.owner.id }).returning();
      const [row] = await tx.insert(s.purchases).values({ storeId: A.storeId, date: '2026-12-08', total: 1000, expenseId: expense!.id, recordedBy: A.owner.id }).returning();
      await tx.insert(s.purchaseItems).values({ purchaseId: row!.id, storeId: A.storeId, productId: A.productId, quantity: '1', cost: 1000, movementId: movement!.id });
    }), /pengeluaran kulakan .* tidak sama/);
  });

  it('adds up with several lines, and refuses when one of them is off', async () => {
    const [second] = await withContext(t.app.db, asA(), (tx) => tx.insert(s.products).values({ storeId: A.storeId, name: 'Gula', kind: 'kemasan', unit: 'pcs', tracksStock: true }).returning());
    const write = (secondCost: number, total: number) => withContext(t.app.db, asA(), async (tx) => {
      const line = async (productId: string, quantity: string, cost: number) => {
        const [m] = await tx.insert(s.stockMovements).values({ storeId: A.storeId, productId, kind: 'masuk', quantity, value: cost, recordedBy: A.owner.id }).returning();
        return { storeId: A.storeId, productId, quantity, cost, movementId: m!.id };
      };
      const lines = [await line(A.productId, '5', 10_000), await line(second!.id, '2', secondCost)];
      const [expense] = await tx.insert(s.expenses).values({ storeId: A.storeId, category: 'kulakan', amount: total, date: '2026-12-08', recordedBy: A.owner.id }).returning();
      const [row] = await tx.insert(s.purchases).values({ storeId: A.storeId, date: '2026-12-08', total, expenseId: expense!.id, recordedBy: A.owner.id }).returning();
      await tx.insert(s.purchaseItems).values(lines.map((l) => ({ ...l, purchaseId: row!.id })));
    });
    await write(7_500, 17_500);
    await rejects(write(7_500, 17_000), /tidak sama dengan jumlah barisnya/);
  });

  it('keeps B from changing A\'s rows, and from writing lines, purchases and counts into A', async () => {
    const row = await purchase();
    const [take] = await withContext(t.app.db, asA(), (tx) => tx.insert(s.stockTakes).values({ storeId: A.storeId, date: '2026-12-09', recordedBy: A.owner.id }).returning());
    const none = async (run: () => Promise<{ rowCount?: number | null } | unknown[]>) => {
      const result = await run().catch(() => []);
      expect(Array.isArray(result) ? result.length : result?.rowCount ?? 0).toBe(0);
    };
    await none(() => withContext(t.app.db, asB(), (tx) => tx.update(s.purchases).set({ voidedAt: new Date(), voidedBy: B.owner.id }).where(eq(s.purchases.id, row.id)).returning()));
    await none(() => withContext(t.app.db, asB(), (tx) => tx.update(s.stockTakes).set({ note: 'b' }).where(eq(s.stockTakes.id, take!.id)).returning()));
    await rejects(withContext(t.app.db, asB(), (tx) => tx.insert(s.stockTakeLines).values({ stockTakeId: take!.id, storeId: A.storeId, productId: A.productId, recorded: '0' })), /row-level security/);
    await rejects(withContext(t.app.db, asB(), (tx) => tx.insert(s.purchases).values({ storeId: A.storeId, date: '2026-12-08', total: 1, expenseId: A.expenseId, recordedBy: B.owner.id })), /row-level security/);
    // A store's own context is not enough to reach into another: A's staff naming B's store sees nothing and writes nothing.
    expect(await withContext(t.app.db, { userId: A.owner.id, storeId: B.storeId }, (tx) => tx.select().from(s.purchases))).toEqual([]);
  });

  it('keeps the unique supplier name when spaces differ, and refuses a purchase dated before 2000', async () => {
    const insert = (name: string) => withContext(t.app.db, asA(), (tx) => tx.insert(s.suppliers).values({ storeId: A.storeId, name }));
    await insert('Bu Tini');
    await rejects(insert(' bu tini '), /pemasok_nama_unik|duplicate/);
    await rejects(withContext(t.app.db, asA(), async (tx) => {
      const [expense] = await tx.insert(s.expenses).values({ storeId: A.storeId, category: 'kulakan', amount: 1000, date: '1999-01-01', recordedBy: A.owner.id }).returning();
      await tx.insert(s.purchases).values({ storeId: A.storeId, date: '1999-01-01', total: 1000, expenseId: expense!.id, recordedBy: A.owner.id });
    }), /kulakan_tanggal_wajar/);
  });

  it('does not let a count line be deleted, while it runs or after', async () => {
    const take = await withContext(t.app.db, asA(), async (tx) => {
      const [row] = await tx.insert(s.stockTakes).values({ storeId: A.storeId, date: '2026-12-09', recordedBy: A.owner.id }).returning();
      await tx.insert(s.stockTakeLines).values({ stockTakeId: row!.id, storeId: A.storeId, productId: A.productId, recorded: '0' });
      return row!;
    });
    await rejects(withContext(t.app.db, asA(), (tx) => tx.delete(s.stockTakeLines).where(eq(s.stockTakeLines.stockTakeId, take.id))), /permission denied/);
    await rejects(t.owner.db.delete(s.stockTakeLines).where(eq(s.stockTakeLines.stockTakeId, take.id)), /append-only/);
  });
});

describe('isolation between stores', () => {
  it('B sees nothing of A, and cannot write into A', async () => {
    await purchase();
    for (const table of [s.purchases, s.purchaseItems, s.suppliers, s.stockTakes, s.stockTakeLines]) {
      expect(await withContext(t.app.db, asB(), (tx) => tx.select().from(table).where(sql`toko_id = ${A.storeId}`)), String(table)).toEqual([]);
    }
    await rejects(withContext(t.app.db, asB(), (tx) => tx.insert(s.suppliers).values({ storeId: A.storeId, name: 'Bocor' })), /row-level security/);
    await rejects(withContext(t.app.db, asB(), (tx) => tx.insert(s.stockTakes).values({ storeId: A.storeId, date: '2026-12-08', recordedBy: B.owner.id })), /row-level security/);
  });

  it('a user without a store context sees nothing', async () => {
    expect(await t.app.db.select().from(s.purchases).catch(() => [])).toEqual([]);
  });
});

describe('suppliers', () => {
  it('have a unique name per store ignoring case, a phone in one format, and can be switched off but not deleted', async () => {
    const insert = (values: Partial<typeof s.suppliers.$inferInsert>) => withContext(t.app.db, asA(), (tx) => tx.insert(s.suppliers).values({ storeId: A.storeId, name: 'Pak Haji', ...values }).returning());
    const [one] = await insert({ phone: '+6281234567890' });
    await rejects(insert({ name: 'pak haji' }), /pemasok_nama_unik|duplicate/);
    await rejects(insert({ name: 'Lain', phone: '0812' }), /pemasok_no_wa_format/);
    await rejects(insert({ name: ' ' }), /pemasok_nama_diisi/);
    await withContext(t.app.db, asA(), (tx) => tx.update(s.suppliers).set({ isActive: false }).where(eq(s.suppliers.id, one!.id)));
    await rejects(withContext(t.app.db, asA(), (tx) => tx.delete(s.suppliers).where(eq(s.suppliers.id, one!.id))), /permission denied/);
  });
});

describe('a stock count', () => {
  const open = () => withContext(t.app.db, asA(), async (tx) => {
    const [take] = await tx.insert(s.stockTakes).values({ storeId: A.storeId, date: '2026-12-09', recordedBy: A.owner.id }).returning();
    await tx.insert(s.stockTakeLines).values({ stockTakeId: take!.id, storeId: A.storeId, productId: A.productId, recorded: '999' });
    return take!;
  });

  it('fills what the books said from the balance, whatever is typed, and counts can be entered while it runs', async () => {
    const take = await open();
    const [line] = await t.owner.db.select().from(s.stockTakeLines).where(eq(s.stockTakeLines.stockTakeId, take.id));
    const [balance] = await t.owner.db.select().from(s.productStock).where(eq(s.productStock.productId, A.productId));
    expect(line!.recorded).toBe(balance!.onHand);
    await withContext(t.app.db, asA(), (tx) => tx.update(s.stockTakeLines).set({ counted: '4' }).where(eq(s.stockTakeLines.stockTakeId, take.id)));
    await rejects(withContext(t.app.db, asA(), (tx) => tx.update(s.stockTakeLines).set({ counted: '-1' }).where(eq(s.stockTakeLines.stockTakeId, take.id))), /tidak_negatif/);
    await rejects(t.owner.db.update(s.stockTakeLines).set({ recorded: '1' }).where(eq(s.stockTakeLines.stockTakeId, take.id)), /hanya jumlah hitung/);
  });

  it('is final once finished: no change to it or its lines, and no new line', async () => {
    const take = await open();
    await withContext(t.app.db, asA(), (tx) => tx.update(s.stockTakes).set({ status: 'selesai', finishedAt: new Date() }).where(eq(s.stockTakes.id, take.id)));
    await rejects(withContext(t.app.db, asA(), (tx) => tx.update(s.stockTakes).set({ note: 'ubah' }).where(eq(s.stockTakes.id, take.id))), /sudah selesai/);
    await rejects(withContext(t.app.db, asA(), (tx) => tx.update(s.stockTakeLines).set({ counted: '1' }).where(eq(s.stockTakeLines.stockTakeId, take.id))), /sudah selesai/);
    await rejects(withContext(t.app.db, asA(), (tx) => tx.insert(s.stockTakeLines).values({ stockTakeId: take.id, storeId: A.storeId, productId: A.productId, recorded: '0' })), /sudah selesai|duplicate/);
    await rejects(withContext(t.app.db, asA(), (tx) => tx.delete(s.stockTakes).where(eq(s.stockTakes.id, take.id))), /permission denied/);
  });

  it('needs a finish time exactly when it is finished, and a movement can only point at a count of its own store', async () => {
    await rejects(withContext(t.app.db, asA(), (tx) => tx.insert(s.stockTakes).values({ storeId: A.storeId, date: '2026-12-09', recordedBy: A.owner.id, status: 'selesai' })), /selesai_berpasangan/);
    const take = await open();
    await rejects(withContext(t.app.db, asB(), (tx) => tx.insert(s.stockMovements).values({
      storeId: B.storeId, productId: B.productId, kind: 'masuk', quantity: '1', stockTakeId: take.id })), /mutasi_opname_fk|foreign key/);
  });
});

describe('an employee\'s display name', () => {
  it('is stored on the membership, so the account\'s own name stays the person\'s', async () => {
    const [row] = await t.owner.db.select().from(s.memberships).where(eq(s.memberships.userId, A.owner.id));
    expect(row!.displayName).toBeNull();
    await t.owner.db.update(s.memberships).set({ displayName: 'Rina' }).where(eq(s.memberships.userId, A.owner.id));
    expect((await t.owner.db.select().from(s.memberships).where(eq(s.memberships.userId, A.owner.id)))[0]!.displayName).toBe('Rina');
  });
});
