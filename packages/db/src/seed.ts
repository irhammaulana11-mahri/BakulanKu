/** Sample data for development. All names and numbers are made up. */
import { eq, sql } from 'drizzle-orm';
import { createDb } from './client';
import { seedDemoData } from './demo-data';
import * as s from './schema';

const url = process.env.DATABASE_MIGRATION_URL;
if (!url) throw new Error('DATABASE_MIGRATION_URL is not set');
if (process.env.NODE_ENV === 'production') throw new Error('Never seed production');

const { pool, db } = createDb(url);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

if ((await db.select().from(s.stores).where(eq(s.stores.slug, 'sayur-bu-siti'))).length === 0) {
  await db.transaction(async (tx) => {
    await tx.insert(s.users).values({ name: 'Admin Dev', phone: '+6280000000001', isPlatformAdmin: true });
    const [owner] = await tx.insert(s.users).values({ name: 'Siti (contoh)', phone: '+6280000000002' }).returning();
    const [market] = await tx.insert(s.markets).values({ name: 'Pasar Contoh', city: 'Kota Contoh' }).returning();
    const [store] = await tx.insert(s.stores).values({
      slug: 'sayur-bu-siti', name: 'Sayur Segar Bu Siti', marketId: market!.id, stall: 'B-12',
      goodsCategory: 'sayur_buah', phone: owner!.phone,
    }).returning();
    const storeId = store!.id;
    await tx.insert(s.memberships).values({ userId: owner!.id, storeId, role: 'pemilik' });
    await tx.insert(s.subscriptions).values({ storeId });
    await tx.execute(sql`select buat_kategori_bawaan(${storeId})`);
    const categories = await tx.select().from(s.categories).where(eq(s.categories.storeId, storeId));
    const categoryId = (name: string) => categories.find((c) => c.name === name)!.id;
    const catalog = [
      ['Bawang merah', 'Bumbu dapur & bahan masakan', 'timbang', 'kg', 38000], ['Cabai rawit', 'Bumbu dapur & bahan masakan', 'timbang', 'kg', 60000],
      ['Tomat', 'Sayur & buah', 'timbang', 'kg', 14000], ['Kangkung', 'Sayur & buah', 'satuan', 'ikat', 3000],
      ['Wortel', 'Sayur & buah', 'timbang', 'kg', 12000],
    ] as const;
    for (const [name, category, kind, unit, price] of catalog) {
      const [product] = await tx.insert(s.products)
        .values({ storeId, name, categoryId: categoryId(category), kind, unit }).returning();
      await tx.insert(s.dailyPrices).values({ storeId, productId: product!.id, date: today, price });
    }
  });
  console.log('Seeded sample data');
} else {
  console.log('Sample data already present');
}
console.log(`Demo data: ${await seedDemoData(db)}`);
await pool.end();
