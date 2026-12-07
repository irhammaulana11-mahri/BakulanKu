/** Sample data for development. All names and numbers are made up. */
import { eq } from 'drizzle-orm';
import { createDb } from './client';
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
    const catalog = [
      ['Bawang merah', 'Bumbu', 'kg', 38000], ['Cabai rawit', 'Bumbu', 'kg', 60000], ['Tomat', 'Sayur', 'kg', 14000],
      ['Kangkung', 'Sayur', 'ikat', 3000], ['Wortel', 'Sayur', 'kg', 12000],
    ] as const;
    for (const [name, category, unit, price] of catalog) {
      const [product] = await tx.insert(s.products).values({ storeId, name, category, unit }).returning();
      await tx.insert(s.dailyPrices).values({ storeId, productId: product!.id, date: today, price });
    }
  });
  console.log('Seeded sample data');
} else {
  console.log('Sample data already present');
}
await pool.end();
