/** Migration 0068: moving stock between two stalls of one owner, in one transaction, without loosening any row-level rule. */
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
type Made = Awaited<ReturnType<typeof createStoreWithData>>;
let MAIN: Made; // the owner's main stall
let BRANCH: Made; // a further stall of the same owner (its own owner row is replaced by the same user)
let OUTSIDER: Made; // another owner's stall
let n = 0;

/** A further stall of `main`, owned by the same person. */
async function branchOf(main: Made, slug: string, marketId: string): Promise<Made> {
  const [store] = await t.owner.db.insert(s.stores)
    .values({ slug, name: slug, marketId, goodsCategory: 'sembako', phone: '+6281200000000', parentId: main.storeId }).returning();
  await t.owner.db.insert(s.memberships).values({ userId: main.owner.id, storeId: store!.id, role: 'pemilik' });
  return { ...main, storeId: store!.id };
}
const rejects = async (promise: Promise<unknown>, pattern: RegExp) => {
  const error = await promise.then(() => null, (e: Error & { cause?: Error }) => e);
  expect(error, 'expected the database to reject').not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ''}`).toMatch(pattern);
};
/** A tracked product with stock on hand and the value of that stock. */
async function goods(store: Made, over: Partial<typeof s.products.$inferInsert> = {}, onHand = '10', value = 50_000) {
  const [row] = await t.owner.db.insert(s.products).values({
    storeId: store.storeId, name: `Barang ${++n}`, kind: 'satuan', unit: 'pcs', tracksStock: true, ...over,
  }).returning();
  await t.owner.db.update(s.productStock).set({ onHand, value }).where(eq(s.productStock.productId, row!.id));
  return row!;
}
const balance = async (product: { id: string }) => (await t.owner.db.select().from(s.productStock).where(eq(s.productStock.productId, product.id)))[0]!;
const as = (store: Made, userId = MAIN.owner.id) => ({ userId, storeId: store.storeId });
const transfer = (from: Made, to: Made, items: { from: string; to: string; quantity: string }[], key: string | null = null, who = MAIN.owner.id) =>
  withContext(t.app.db, as(from, who), async (tx) => {
    const payload = JSON.stringify(items.map((i) => ({ dari_produk: i.from, ke_produk: i.to, jumlah: i.quantity })));
    return (await tx.execute(sql`select buat_transfer_stok(${from.storeId}::uuid, ${to.storeId}::uuid, 'catatan', ${key}, ${payload}::jsonb) as id`)).rows[0]!.id as string;
  });
const cancel = (id: string, reason = 'Salah kirim', who = MAIN.owner.id, store: Made = MAIN) =>
  withContext(t.app.db, as(store, who), (tx) => tx.execute(sql`select batalkan_transfer_stok(${id}::uuid, ${reason})`));

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  MAIN = await createStoreWithData(t.owner.db, 'transfer-utama', market!.id);
  BRANCH = await branchOf(MAIN, 'transfer-cabang', market!.id);
  OUTSIDER = await createStoreWithData(t.owner.db, 'transfer-luar', market!.id);
});
afterAll(async () => t?.drop());

describe('a transfer', () => {
  it('takes stock out of one stall and into the other in one go, carrying the weighted cost', async () => {
    const from = await goods(MAIN, { name: 'Gula' }, '10', 50_000); // 5.000 each
    const to = await goods(BRANCH, { name: 'Gula' }, '4', 24_000); // 6.000 each
    const id = await transfer(MAIN, BRANCH, [{ from: from.id, to: to.id, quantity: '4' }]);
    expect(await balance(from)).toMatchObject({ onHand: '6.000', value: 30_000 });
    expect(await balance(to)).toMatchObject({ onHand: '8.000', value: 44_000 });
    const moves = await t.owner.db.select().from(s.stockMovements).where(eq(s.stockMovements.transferId, id));
    expect(moves.map((m) => [m.kind, m.storeId === MAIN.storeId ? 'asal' : 'tujuan', m.quantity, m.value]).sort()).toEqual([
      ['keluar', 'asal', '-4.000', -20_000], ['masuk', 'tujuan', '4.000', 20_000],
    ]);
    const [row] = await t.owner.db.select().from(s.stockTransfers).where(eq(s.stockTransfers.id, id));
    expect(row).toMatchObject({ status: 'selesai', number: expect.any(Number), groupStoreId: MAIN.storeId, createdBy: MAIN.owner.id });
    const items = await t.owner.db.select().from(s.stockTransferItems).where(eq(s.stockTransferItems.transferId, id));
    expect(items).toEqual([expect.objectContaining({ quantity: '4.000', costValue: 20_000 })]);
  });

  it('moves all of the value when it moves all of the stock, and numbers the transfers of a group one after another', async () => {
    const from = await goods(MAIN, {}, '3', 10_001);
    const to = await goods(BRANCH, {}, '0', 0);
    const first = await transfer(MAIN, BRANCH, [{ from: from.id, to: to.id, quantity: '3' }]);
    expect(await balance(from)).toMatchObject({ onHand: '0.000', value: 0 });
    expect(await balance(to)).toMatchObject({ onHand: '3.000', value: 10_001 });
    const second = await transfer(BRANCH, MAIN, [{ from: to.id, to: from.id, quantity: '1' }]);
    const numbers = await t.owner.db.select({ id: s.stockTransfers.id, n: s.stockTransfers.number }).from(s.stockTransfers);
    const byId = new Map(numbers.map((r) => [r.id, r.n]));
    expect(byId.get(second)).toBe(byId.get(first)! + 1);
  });

  it('refuses more than the source holds, and leaves nothing half done', async () => {
    const from = await goods(MAIN, { name: 'Terbatas' }, '2', 2_000);
    const other = await goods(MAIN, {}, '5', 5_000);
    const to = await goods(BRANCH);
    const to2 = await goods(BRANCH);
    await rejects(transfer(MAIN, BRANCH, [{ from: other.id, to: to2.id, quantity: '1' }, { from: from.id, to: to.id, quantity: '3' }]), /transfer_stok:stok_kurang:Terbatas/);
    expect(await balance(other)).toMatchObject({ onHand: '5.000', value: 5_000 });
    expect(await balance(to2)).toMatchObject({ onHand: '10.000' });
    expect(await t.owner.db.select().from(s.stockMovements).where(eq(s.stockMovements.productId, other.id))).toHaveLength(0);
  });

  it('wants the same base unit, tracked stock, whole pieces for counted goods, and no product twice', async () => {
    const pcs = await goods(MAIN, { unit: 'pcs' });
    const kg = await goods(BRANCH, { unit: 'kg', kind: 'timbang' });
    const untracked = await goods(BRANCH, { tracksStock: false });
    const target = await goods(BRANCH, { unit: 'pcs' });
    const weighed = await goods(MAIN, { unit: 'kg', kind: 'timbang' });
    const weighedTo = await goods(BRANCH, { unit: 'kg', kind: 'timbang' });
    await rejects(transfer(MAIN, BRANCH, [{ from: pcs.id, to: kg.id, quantity: '1' }]), /satuan_beda/);
    await rejects(transfer(MAIN, BRANCH, [{ from: pcs.id, to: untracked.id, quantity: '1' }]), /produk_tak_dilacak/);
    await rejects(transfer(MAIN, BRANCH, [{ from: pcs.id, to: target.id, quantity: '1.5' }]), /jumlah_bulat/);
    await rejects(transfer(MAIN, BRANCH, [{ from: pcs.id, to: target.id, quantity: '0' }]), /jumlah_tidak_valid/);
    await rejects(transfer(MAIN, BRANCH, [{ from: pcs.id, to: target.id, quantity: '1' }, { from: pcs.id, to: target.id, quantity: '1' }]), /produk_dobel/);
    await rejects(transfer(MAIN, BRANCH, []), /item_kosong/);
    await transfer(MAIN, BRANCH, [{ from: weighed.id, to: weighedTo.id, quantity: '1.5' }]); // weighed goods may be fractions
    expect(await balance(weighedTo)).toMatchObject({ onHand: '11.500' });
  });

  it('keeps tobacco with tobacco', async () => {
    const [cat] = await t.owner.db.insert(s.categories).values({ storeId: MAIN.storeId, name: 'Rokok', tobacco: true }).returning();
    const smoke = await goods(MAIN, { name: 'Rokok A', categoryId: cat!.id, unit: 'bungkus' });
    const plain = await goods(BRANCH, { unit: 'bungkus' });
    await rejects(transfer(MAIN, BRANCH, [{ from: smoke.id, to: plain.id, quantity: '1' }]), /tembakau_beda/);
  });

  it('is the owner\'s alone, between stalls of one group, and refuses a stranger, another owner\'s stall, an employee and itself', async () => {
    const a = await goods(MAIN);
    const b = await goods(BRANCH);
    const x = await goods(OUTSIDER);
    await rejects(transfer(MAIN, OUTSIDER, [{ from: a.id, to: x.id, quantity: '1' }]), /transfer_stok:tidak_diizinkan/);
    await rejects(transfer(OUTSIDER, MAIN, [{ from: x.id, to: a.id, quantity: '1' }]), /transfer_stok:tidak_diizinkan/);
    await rejects(transfer(MAIN, BRANCH, [{ from: a.id, to: b.id, quantity: '1' }], null, OUTSIDER.owner.id), /transfer_stok:tidak_diizinkan/);
    await rejects(transfer(MAIN, MAIN, [{ from: a.id, to: a.id, quantity: '1' }]), /lapak_sama/);
    // The same owner of two stalls that are not in one group: no.
    const [market] = await t.owner.db.select().from(s.markets);
    const apart = await createStoreWithData(t.owner.db, 'transfer-lepas', market!.id);
    await t.owner.db.insert(s.memberships).values({ userId: MAIN.owner.id, storeId: apart.storeId, role: 'pemilik' });
    const c = await goods(apart);
    await rejects(transfer(MAIN, apart, [{ from: a.id, to: c.id, quantity: '1' }]), /transfer_stok:beda_grup/);
    // An employee of a stall owns nothing.
    const [helper] = await t.owner.db.insert(s.users).values({ name: 'Pegawai', phone: '+628120009999' }).returning();
    await t.owner.db.insert(s.memberships).values({ userId: helper!.id, storeId: MAIN.storeId, role: 'karyawan' });
    await rejects(transfer(MAIN, BRANCH, [{ from: a.id, to: b.id, quantity: '1' }], null, helper!.id), /transfer_stok:tidak_diizinkan/);
    await rejects(withContext(t.app.db, { userId: undefined as never, storeId: MAIN.storeId }, (tx) => tx.execute(sql`select buat_transfer_stok(${MAIN.storeId}::uuid, ${BRANCH.storeId}::uuid, null, null, '[]'::jsonb)`)), /transfer_stok:tidak_diizinkan/);
  });

  it('refuses a stall that is switched off', async () => {
    const a = await goods(MAIN);
    const b = await goods(BRANCH);
    await t.owner.db.update(s.stores).set({ status: 'nonaktif' }).where(eq(s.stores.id, BRANCH.storeId));
    try { await rejects(transfer(MAIN, BRANCH, [{ from: a.id, to: b.id, quantity: '1' }]), /lapak_nonaktif/); }
    finally { await t.owner.db.update(s.stores).set({ status: 'aktif' }).where(eq(s.stores.id, BRANCH.storeId)); }
  });

  it('answers a retry with the same key by the same transfer, and refuses the key for another stall or person', async () => {
    const a = await goods(MAIN);
    const b = await goods(BRANCH);
    const first = await transfer(MAIN, BRANCH, [{ from: a.id, to: b.id, quantity: '1' }], 'kunci-transfer-1');
    const again = await transfer(MAIN, BRANCH, [{ from: a.id, to: b.id, quantity: '1' }], 'kunci-transfer-1');
    expect(again).toBe(first);
    expect(await balance(a)).toMatchObject({ onHand: '9.000' });
    const [market] = await t.owner.db.select().from(s.markets);
    const third = await branchOf(MAIN, 'transfer-ketiga', market!.id);
    const c = await goods(third);
    await rejects(transfer(MAIN, third, [{ from: a.id, to: c.id, quantity: '1' }], 'kunci-transfer-1'), /kunci_dipakai/);
  });

  it('never touches the cash book, and writes the audit log', async () => {
    const a = await goods(MAIN);
    const b = await goods(BRANCH);
    const before = await t.owner.db.select().from(s.cashEntries);
    const id = await transfer(MAIN, BRANCH, [{ from: a.id, to: b.id, quantity: '1' }]);
    expect(await t.owner.db.select().from(s.cashEntries)).toHaveLength(before.length);
    const rows = await t.owner.db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, 'transfer_stok.buat'), eq(s.auditLogs.objectId, id)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ category: 'keuangan', result: 'berhasil', actorUserId: MAIN.owner.id });
  });
});

describe('cancelling a transfer', () => {
  it('sends the stock back with the cost it now carries, marks it cancelled, and cannot be done twice', async () => {
    const from = await goods(MAIN, {}, '10', 50_000);
    const to = await goods(BRANCH, {}, '0', 0);
    const id = await transfer(MAIN, BRANCH, [{ from: from.id, to: to.id, quantity: '4' }]);
    await cancel(id);
    expect(await balance(from)).toMatchObject({ onHand: '10.000', value: 50_000 });
    expect(await balance(to)).toMatchObject({ onHand: '0.000', value: 0 });
    const [row] = await t.owner.db.select().from(s.stockTransfers).where(eq(s.stockTransfers.id, id));
    expect(row).toMatchObject({ status: 'dibatalkan', cancelledBy: MAIN.owner.id, cancelReason: 'Salah kirim' });
    await rejects(cancel(id), /sudah_dibatalkan/);
    const rows = await t.owner.db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, 'transfer_stok.batal'), eq(s.auditLogs.objectId, id)));
    expect(rows[0]).toMatchObject({ reason: 'Salah kirim' });
  });

  it('is refused when the destination no longer holds what came in, and needs a reason', async () => {
    const from = await goods(MAIN, {}, '10', 10_000);
    const to = await goods(BRANCH, {}, '0', 0);
    const id = await transfer(MAIN, BRANCH, [{ from: from.id, to: to.id, quantity: '5' }]);
    await t.owner.db.insert(s.stockMovements).values({ storeId: BRANCH.storeId, productId: to.id, kind: 'keluar', quantity: '-3', value: -3_000 });
    await rejects(cancel(id), /stok_tujuan_kurang/);
    await rejects(cancel(id, '  '), /alasan_wajib/);
    expect(await balance(from)).toMatchObject({ onHand: '5.000' });
    expect((await t.owner.db.select().from(s.stockTransfers).where(eq(s.stockTransfers.id, id)))[0]!.status).toBe('selesai');
  });

  it('is the owner of the group\'s alone', async () => {
    const a = await goods(MAIN);
    const b = await goods(BRANCH);
    const id = await transfer(MAIN, BRANCH, [{ from: a.id, to: b.id, quantity: '1' }]);
    await rejects(cancel(id, 'x', OUTSIDER.owner.id, OUTSIDER), /transfer_stok:tidak_ada/);
  });
});

describe('records and row-level security', () => {
  it('can be read by the group\'s owner from any of their stalls, and by nobody else', async () => {
    const a = await goods(MAIN);
    const b = await goods(BRANCH);
    const id = await transfer(MAIN, BRANCH, [{ from: a.id, to: b.id, quantity: '1' }]);
    for (const store of [MAIN, BRANCH]) {
      expect(await withContext(t.app.db, as(store), (tx) => tx.select().from(s.stockTransfers).where(eq(s.stockTransfers.id, id)))).toHaveLength(1);
      expect(await withContext(t.app.db, as(store), (tx) => tx.select().from(s.stockTransferItems).where(eq(s.stockTransferItems.transferId, id)))).toHaveLength(1);
    }
    expect(await withContext(t.app.db, as(OUTSIDER, OUTSIDER.owner.id), (tx) => tx.select().from(s.stockTransfers).where(eq(s.stockTransfers.id, id)))).toHaveLength(0);
    expect(await withContext(t.app.db, as(OUTSIDER, OUTSIDER.owner.id), (tx) => tx.select().from(s.stockTransferItems).where(eq(s.stockTransferItems.transferId, id)))).toHaveLength(0);
  });

  it('cannot be written, changed or deleted by the app, and a record never changes behind the functions', async () => {
    const a = await goods(MAIN);
    const b = await goods(BRANCH);
    const id = await transfer(MAIN, BRANCH, [{ from: a.id, to: b.id, quantity: '1' }]);
    await rejects(withContext(t.app.db, as(MAIN), (tx) => tx.insert(s.stockTransfers).values({ groupStoreId: MAIN.storeId, fromStoreId: MAIN.storeId, toStoreId: BRANCH.storeId, number: 999, createdBy: MAIN.owner.id })), /permission denied/);
    await rejects(withContext(t.app.db, as(MAIN), (tx) => tx.update(s.stockTransfers).set({ note: 'x' }).where(eq(s.stockTransfers.id, id))), /permission denied/);
    await rejects(withContext(t.app.db, as(MAIN), (tx) => tx.delete(s.stockTransferItems).where(eq(s.stockTransferItems.transferId, id))), /permission denied/);
    await rejects(t.owner.db.update(s.stockTransfers).set({ note: 'ubah' }).where(eq(s.stockTransfers.id, id)), /tidak boleh diubah/);
    await rejects(t.owner.db.delete(s.stockTransfers).where(eq(s.stockTransfers.id, id)), /tidak boleh dihapus/);
    await rejects(t.owner.db.update(s.stockTransferItems).set({ quantity: '9' }).where(eq(s.stockTransferItems.transferId, id)), /append|immutable|tidak boleh|cannot/i);
  });

  it('does not let a stall see the other stall\'s stock or movements the ordinary way', async () => {
    const a = await goods(MAIN);
    const b = await goods(BRANCH);
    await transfer(MAIN, BRANCH, [{ from: a.id, to: b.id, quantity: '1' }]);
    expect(await withContext(t.app.db, as(MAIN), (tx) => tx.select().from(s.productStock).where(eq(s.productStock.productId, b.id)))).toHaveLength(0);
    expect(await withContext(t.app.db, as(BRANCH), (tx) => tx.select().from(s.stockMovements).where(eq(s.stockMovements.productId, a.id)))).toHaveLength(0);
  });
});
