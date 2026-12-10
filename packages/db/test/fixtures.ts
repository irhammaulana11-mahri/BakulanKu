import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../src/client';
import * as s from '../src/schema';

let phone = 0;
const nextPhone = () => `+62812000${String(++phone).padStart(5, '0')}`;

export async function createUser(db: Database, name: string, isPlatformAdmin = false) {
  const [user] = await db.insert(s.users).values({ name, phone: nextPhone(), isPlatformAdmin }).returning();
  return user!;
}

/** One store with an owner and at least one row in every store-scoped table. */
export async function createStoreWithData(db: Database, slug: string, marketId: string) {
  const owner = await createUser(db, `Owner ${slug}`);
  const [store] = await db.insert(s.stores)
    .values({ slug, name: slug, marketId, goodsCategory: 'sayur_buah', phone: owner.phone }).returning();
  const storeId = store!.id;
  await db.insert(s.memberships).values({ userId: owner.id, storeId, role: 'pemilik' });
  await db.insert(s.storeBankAccounts).values({ storeId, bankName: 'BRI', accountNumber: '1234567890', accountHolder: slug });
  await db.insert(s.storeQris).values({ storeId, payload: '0'.repeat(60), merchantName: slug.slice(0, 25), updatedBy: owner.id });
  await db.execute(sql`select buat_kategori_bawaan(${storeId})`);
  const [category] = await db.select().from(s.categories)
    .where(and(eq(s.categories.storeId, storeId), eq(s.categories.name, 'Sayur & buah')));
  const [product] = await db.insert(s.products)
    .values({ storeId, name: 'Tomat', kind: 'timbang', categoryId: category!.id, unit: 'kg' }).returning();
  await db.insert(s.dailyPrices).values({ storeId, productId: product!.id, date: '2026-12-07', price: 14000 });
  const tokenHash = randomUUID();
  const [order] = await db.insert(s.orders).values({
    storeId, buyerName: 'Bu Sri', buyerPhone: nextPhone(), source: 'web', estimatedTotal: 14000, trackingTokenHash: tokenHash,
  }).returning();
  const orderId = order!.id;
  const [item] = await db.insert(s.orderItems).values({
    orderId, storeId, productId: product!.id, productName: 'Tomat', unit: 'kg',
    requestedQuantity: '1', unitPrice: 14000, estimatedSubtotal: 14000,
  }).returning();
  await db.insert(s.orderItemCosts).values({ orderItemId: item!.id, storeId, cost: 9000 });
  await db.insert(s.stockMovements).values({ storeId, productId: product!.id, kind: 'masuk', quantity: '10', value: 100000 });
  await db.insert(s.payments).values({ storeId, orderId, channel: 'tunai', amount: 14000 });
  const [expense] = await db.insert(s.expenses)
    .values({ storeId, category: 'kulakan', amount: 5000, date: '2026-12-07', recordedBy: owner.id }).returning();
  const [cash] = await db.insert(s.cashEntries)
    .values({ storeId, direction: 'keluar', amount: 5000, source: 'pengeluaran', expenseId: expense!.id, date: '2026-12-07' })
    .returning();
  const [customer] = await db.insert(s.customers).values({ storeId, name: 'Pak Darto', phone: nextPhone() }).returning();
  await db.insert(s.receivables).values({ storeId, customerId: customer!.id, kind: 'utang', amount: 9000, recordedBy: owner.id });
  await db.insert(s.subscriptions).values({ storeId });
  await db.insert(s.invoices).values({
    storeId, plan: 'pedagang', amount: 29000, periodStart: '2026-12-01', periodEnd: '2026-12-31', dueDate: '2026-12-01',
  });
  await db.insert(s.auditLogs).values({ actorUserId: owner.id, actorRole: 'pemilik', action: 'x', category: 'akun', storeId });

  return { owner, storeId, productId: product!.id, orderId, tokenHash, cashId: cash!.id, expenseId: expense!.id };
}
