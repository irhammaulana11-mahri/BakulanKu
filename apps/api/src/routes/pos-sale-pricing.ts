/** Pricing the lines of a till sale and checking the shelf. */
import { schema as s, type Transaction } from '@bakulanku/db';
import { parseQuantity, parseStock, priceLine, toBaseQuantity, type apiSchema } from '@bakulanku/shared';
import { and, asc, desc, eq, inArray, lte } from 'drizzle-orm';
import type { z } from 'zod';
import { trimDecimal } from '../store-time';
import { Refused } from './store-scope';

export type SaleBody = z.infer<typeof apiSchema.posSaleBody>;

/** Shown on the order and the receipt: nobody is asked for a name or a number at the stall. */
export const WALK_IN_BUYER = 'Pembeli di lapak';

/** The lines as the store sells them right now. Unlike an online order, tobacco is allowed, since the buyer is standing there. */
export async function priceLines(tx: Transaction, storeId: string, today: string, items: SaleBody['items']) {
  const rows = await tx.select({ unit: s.productUnits, product: s.products }).from(s.productUnits)
    .innerJoin(s.products, eq(s.products.id, s.productUnits.productId))
    .where(and(inArray(s.productUnits.id, items.map((i) => i.unitId)), eq(s.products.storeId, storeId),
      eq(s.products.isActive, true), eq(s.products.isIngredient, false), eq(s.productUnits.isActive, true)));
  const daily = await tx.selectDistinctOn([s.dailyPrices.productId], { productId: s.dailyPrices.productId, price: s.dailyPrices.price })
    .from(s.dailyPrices).where(and(inArray(s.dailyPrices.productId, items.map((i) => i.productId)), lte(s.dailyPrices.date, today)))
    .orderBy(s.dailyPrices.productId, desc(s.dailyPrices.date));

  return items.map((item) => {
    const row = rows.find((r) => r.unit.id === item.unitId && r.product.id === item.productId);
    const usesDaily = row && row.unit.isBase && row.product.kind !== 'kemasan';
    const price = !row ? null : usesDaily ? daily.find((d) => d.productId === row.product.id)?.price ?? null : row.unit.price;
    if (!row || price === null) {
      throw new Refused(400, 'barang_tidak_tersedia', 'Ada barang yang tidak dijual atau belum ada harganya. Muat ulang halaman Kasir.');
    }
    const { product, unit } = row;
    if (!product.inStock && !product.tracksStock) throw new Refused(409, 'barang_habis', `${product.name} sedang ditandai kosong.`);
    const weighed = unit.isBase && product.kind === 'timbang';
    if (!weighed && parseQuantity(item.quantity) % 1000n !== 0n) {
      throw new Refused(400, 'jumlah_pecahan', `${product.name} dijual per ${unit.name}, jadi jumlahnya harus bulat.`);
    }
    const wholesale = unit.wholesalePrice !== null && unit.wholesaleMinQuantity !== null
      ? { price: unit.wholesalePrice, minQuantity: trimDecimal(unit.wholesaleMinQuantity) } : undefined;
    const line = priceLine(item.quantity, { price, wholesale }, { weighed });
    return {
      storeId, productId: product.id, unitId: unit.id, productName: product.name, unit: unit.name, tracksStock: product.tracksStock,
      serviceDurationHours: product.serviceDurationHours ?? null,
      content: trimDecimal(unit.content), requestedQuantity: item.quantity, finalQuantity: item.quantity,
      unitPrice: line.unitPrice, estimatedSubtotal: line.total, finalSubtotal: line.total,
    };
  });
}

/** Stock counts what is on the shelf: the goods are in the buyer's hands, so none of it can be spoken for. */
export async function checkShelf(tx: Transaction, lines: Awaited<ReturnType<typeof priceLines>>) {
  const needed = new Map<string, { name: string; base: bigint }>();
  for (const line of lines.filter((l) => l.tracksStock)) {
    const entry = needed.get(line.productId) ?? { name: line.productName, base: 0n };
    try {
      entry.base += parseStock(toBaseQuantity(line.finalQuantity, line.content));
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw new Refused(400, 'jumlah_terlalu_besar', `Jumlah ${line.productName} terlalu besar. Periksa lagi jumlahnya.`);
    }
    needed.set(line.productId, entry);
  }
  if (needed.size === 0) return;
  // Locked in product order, as everyone who changes stock does, so two sales at once cannot both take the last piece.
  const balances = await tx.select().from(s.productStock).where(inArray(s.productStock.productId, [...needed.keys()]))
    .orderBy(asc(s.productStock.productId)).for('update');
  for (const [productId, { name, base }] of needed) {
    const balance = balances.find((b) => b.productId === productId);
    if (!balance || parseStock(balance.onHand) < base) {
      throw new Refused(409, 'stok_kurang', `Stok ${name} tidak cukup untuk jumlah ini. Cek lagi stoknya.`);
    }
  }
}
