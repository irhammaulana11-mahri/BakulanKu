/**
 * Dummy data so a development system has something to show on every screen. Everything here is made up: names, numbers and prices.
 * It only writes rows that are valid for the database's own rules (units come from the base-unit trigger, stock moves through
 * `stok_mutasi`, cash for an expense is written with it). It adds to the one store `seed.ts` makes ("sayur-bu-siti") and is
 * skipped once its own marker store ("kelontong-pak-hadi") exists, so running the seed again changes nothing.
 * Nothing here is ever sent anywhere: the phone numbers are in a range that belongs to no one.
 */
import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { Database } from './client';
import * as s from './schema';

const MARKER = 'kelontong-pak-hadi';
const day = (offset: number, from = new Date()) => new Date(from.getTime() + offset * 86_400_000);
const dateOf = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date);

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

interface Item { name: string; category: string; kind: 'timbang' | 'satuan' | 'kemasan'; unit: string; price: number; stock?: number; cost?: number }

async function addProducts(tx: Tx, storeId: string, today: string, items: Item[]) {
  const categories = await tx.select().from(s.categories).where(eq(s.categories.storeId, storeId));
  const made: Record<string, { id: string; unitId: string; price: number }> = {};
  for (const item of items) {
    const [existing] = await tx.select().from(s.products).where(and(eq(s.products.storeId, storeId), eq(s.products.name, item.name)));
    const product = existing ?? (await tx.insert(s.products).values({
      storeId, name: item.name, categoryId: categories.find((c) => c.name === item.category)!.id, kind: item.kind, unit: item.unit,
      tracksStock: item.kind === 'kemasan' || item.stock !== undefined,
    }).returning())[0]!;
    // The database made the base unit from the product's unit.
    const [unit] = await tx.select().from(s.productUnits).where(and(eq(s.productUnits.productId, product.id), eq(s.productUnits.isBase, true)));
    if (!existing) {
      if (item.kind === 'kemasan') await tx.update(s.productUnits).set({ price: item.price }).where(eq(s.productUnits.id, unit!.id));
      else await tx.insert(s.dailyPrices).values({ storeId, productId: product.id, date: today, price: item.price }).onConflictDoNothing();
      if (item.stock !== undefined) {
        await tx.insert(s.stockMovements).values({
          storeId, productId: product.id, kind: 'masuk', quantity: String(item.stock), value: Math.round(item.stock * (item.cost ?? item.price * 0.75)),
        });
      }
    }
    made[item.name] = { id: product.id, unitId: unit!.id, price: item.price };
  }
  return made;
}

async function addOrder(tx: Tx, storeId: string, buyer: { name: string; phone: string }, lines: { product: { id: string; unitId: string; price: number }; name: string; unit: string; quantity: number }[], note?: string) {
  const total = lines.reduce((sum, line) => sum + Math.round(line.product.price * line.quantity), 0);
  const [order] = await tx.insert(s.orders).values({
    storeId, buyerName: buyer.name, buyerPhone: buyer.phone, source: 'web', estimatedTotal: total, note,
    // Nobody holds the secret behind this hash, so the buyer's own link does not exist; the store's board shows the order.
    trackingTokenHash: randomUUID(),
  }).returning();
  for (const line of lines) {
    await tx.insert(s.orderItems).values({
      orderId: order!.id, storeId, productId: line.product.id, unitId: line.product.unitId, productName: line.name, unit: line.unit,
      requestedQuantity: String(line.quantity), unitPrice: line.product.price, estimatedSubtotal: Math.round(line.product.price * line.quantity),
    });
  }
}

export async function seedDemoData(db: Database): Promise<'seeded' | 'already-present'> {
  const [marker] = await db.select().from(s.stores).where(eq(s.stores.slug, MARKER));
  if (marker) return 'already-present';
  const [siti] = await db.select().from(s.stores).where(eq(s.stores.slug, 'sayur-bu-siti'));
  if (!siti) throw new Error('Run the base seed first: it makes "sayur-bu-siti"');
  const today = dateOf(new Date());

  await db.transaction(async (tx) => {
    const user = async (name: string, phone: string) =>
      (await tx.insert(s.users).values({ name, phone }).onConflictDoUpdate({ target: s.users.phone, set: { name } }).returning())[0]!;
    const [admin] = await tx.select().from(s.users).where(eq(s.users.isPlatformAdmin, true));

    // Platform: prices and the account that subscription transfers go to (what an owner sees on the Langganan page).
    for (const [planName, cycle, price] of [['pedagang', 'bulanan', 29_000], ['pedagang', 'tahunan', 290_000], ['juragan', 'bulanan', 59_000], ['juragan', 'tahunan', 590_000]] as const) {
      await tx.update(s.planPrices).set({ price, updatedBy: admin?.id }).where(and(eq(s.planPrices.plan, planName), eq(s.planPrices.cycle, cycle)));
    }
    await tx.insert(s.platformBankAccount).values({ id: 1, bankName: 'BCA', accountNumber: '0123456789', accountHolder: 'PT Contoh BakulanKu' })
      .onConflictDoUpdate({ target: s.platformBankAccount.id, set: { bankName: 'BCA', accountNumber: '0123456789', accountHolder: 'PT Contoh BakulanKu' } });

    const [pasarLain] = await tx.insert(s.markets).values({ name: 'Pasar Baru Contoh', city: 'Kota Contoh' }).returning();

    // --- Bu Siti's store: paid plan, a bank account, an employee, more goods, orders, spending, one unpaid invoice.
    const siti$ = siti.id;
    await tx.update(s.subscriptions).set({ plan: 'pedagang', currentPeriodEndsAt: day(20) }).where(eq(s.subscriptions.storeId, siti$));
    await tx.insert(s.storeBankAccounts).values({ storeId: siti$, bankName: 'BRI', accountNumber: '1234567890', accountHolder: 'Siti Contoh' }).onConflictDoNothing();
    await tx.insert(s.invoices).values({
      storeId: siti$, plan: 'pedagang', amount: 29_000, periodStart: dateOf(day(20)), periodEnd: dateOf(day(50)), dueDate: dateOf(day(20)),
    });
    const rina = await user('Rina (karyawan contoh)', '+6280000000003');
    await tx.insert(s.memberships).values({ userId: rina.id, storeId: siti$, role: 'karyawan', grants: { 'produk.ubah': true, 'pengeluaran.catat': true } }).onConflictDoNothing();
    const veg = await addProducts(tx, siti$, today, [
      { name: 'Bawang merah', category: 'Bumbu dapur & bahan masakan', kind: 'timbang', unit: 'kg', price: 38_000 },
      { name: 'Tomat', category: 'Sayur & buah', kind: 'timbang', unit: 'kg', price: 14_000 },
      { name: 'Kangkung', category: 'Sayur & buah', kind: 'satuan', unit: 'ikat', price: 3_000 },
      { name: 'Wortel', category: 'Sayur & buah', kind: 'timbang', unit: 'kg', price: 12_000 },
      { name: 'Jeruk', category: 'Sayur & buah', kind: 'timbang', unit: 'kg', price: 22_000 },
      { name: 'Telur ayam', category: 'Sembako & curah', kind: 'timbang', unit: 'kg', price: 29_000, stock: 40, cost: 25_000 },
      { name: 'Minyak goreng 1 L', category: 'Sembako & curah', kind: 'kemasan', unit: 'pcs', price: 18_500, stock: 24, cost: 16_000 },
      { name: 'Gula pasir 1 kg', category: 'Sembako & curah', kind: 'kemasan', unit: 'pcs', price: 17_000, stock: 30, cost: 14_500 },
    ]);
    const v = (name: string) => veg[name]!;
    await addOrder(tx, siti$, { name: 'Bu Ani', phone: '+6280000000011' }, [
      { product: v('Tomat'), name: 'Tomat', unit: 'kg', quantity: 1.5 }, { product: v('Kangkung'), name: 'Kangkung', unit: 'ikat', quantity: 3 },
    ], 'Yang masih segar ya');
    await addOrder(tx, siti$, { name: 'Pak Budi', phone: '+6280000000012' }, [
      { product: v('Bawang merah'), name: 'Bawang merah', unit: 'kg', quantity: 0.5 }, { product: v('Wortel'), name: 'Wortel', unit: 'kg', quantity: 1 },
    ]);
    await addOrder(tx, siti$, { name: 'Mbak Dewi', phone: '+6280000000013' }, [
      { product: v('Minyak goreng 1 L'), name: 'Minyak goreng 1 L', unit: 'pcs', quantity: 2 }, { product: v('Gula pasir 1 kg'), name: 'Gula pasir 1 kg', unit: 'pcs', quantity: 1 },
    ]);
    for (const [category, amount, memo] of [['kulakan', 350_000, 'Belanja sayur subuh'], ['transport', 25_000, 'Ongkos angkut']] as const) {
      const [expense] = await tx.insert(s.expenses).values({ storeId: siti$, category, amount, date: today, recordedBy: rina.id, note: memo }).returning();
      await tx.insert(s.cashEntries).values({ storeId: siti$, direction: 'keluar', amount, source: 'pengeluaran', expenseId: expense!.id, date: today });
    }

    // --- A small grocery store on the free plan, sold by packs (the stock goes down as orders are accepted).
    const hadi = await user('Pak Hadi (contoh)', '+6280000000004');
    const [kelontong] = await tx.insert(s.stores).values({
      slug: MARKER, name: 'Kelontong Pak Hadi', marketId: pasarLain!.id, stall: 'A-03', goodsCategory: 'sembako', phone: hadi.phone,
    }).returning();
    const hadi$ = kelontong!.id;
    await tx.insert(s.memberships).values({ userId: hadi.id, storeId: hadi$, role: 'pemilik' });
    await tx.insert(s.subscriptions).values({ storeId: hadi$ });
    await tx.execute(sql`select buat_kategori_bawaan(${hadi$})`);
    const grocery = await addProducts(tx, hadi$, today, [
      { name: 'Beras 5 kg', category: 'Sembako & curah', kind: 'kemasan', unit: 'pcs', price: 68_000, stock: 20, cost: 62_000 },
      { name: 'Mi instan goreng', category: 'Mie instan & makanan kering', kind: 'kemasan', unit: 'pcs', price: 3_500, stock: 100, cost: 2_900 },
      { name: 'Kopi sachet', category: 'Minuman & sachet', kind: 'kemasan', unit: 'pcs', price: 2_000, stock: 120, cost: 1_500 },
      { name: 'Sabun mandi', category: 'Kebersihan diri', kind: 'kemasan', unit: 'pcs', price: 4_500, stock: 3, cost: 3_600 },
    ]);
    await addOrder(tx, hadi$, { name: 'Bu Lilis', phone: '+6280000000014' }, [
      { product: grocery['Beras 5 kg']!, name: 'Beras 5 kg', unit: 'pcs', quantity: 1 }, { product: grocery['Mi instan goreng']!, name: 'Mi instan goreng', unit: 'pcs', quantity: 10 },
    ]);

    // --- A fish store on the top plan, for the admin's lists and for the larger employee limit.
    const ani = await user('Mbak Ani (contoh)', '+6280000000005');
    const [ikan] = await tx.insert(s.stores).values({
      slug: 'ikan-mbak-ani', name: 'Ikan Segar Mbak Ani', marketId: pasarLain!.id, stall: 'C-07', goodsCategory: 'daging_ikan', phone: ani.phone,
    }).returning();
    const ani$ = ikan!.id;
    await tx.insert(s.memberships).values({ userId: ani.id, storeId: ani$, role: 'pemilik' });
    await tx.insert(s.subscriptions).values({ storeId: ani$, plan: 'juragan', currentPeriodEndsAt: day(300) });
    await tx.execute(sql`select buat_kategori_bawaan(${ani$})`);
    await addProducts(tx, ani$, today, [
      { name: 'Ikan nila', category: 'Daging, ayam & ikan', kind: 'timbang', unit: 'kg', price: 32_000 },
      { name: 'Udang', category: 'Daging, ayam & ikan', kind: 'timbang', unit: 'kg', price: 70_000 },
    ]);

    // --- Someone waiting for the admin to approve.
    await tx.insert(s.merchantRegistrations).values({
      name: 'Pak Joko (contoh)', phone: '+6280000000006', storeName: 'Bumbu Pak Joko', marketId: pasarLain!.id,
      goodsCategory: 'bumbu_rempah', status: 'menunggu_verifikasi', otpVerifiedAt: new Date(),
    });
  });
  return 'seeded';
}
