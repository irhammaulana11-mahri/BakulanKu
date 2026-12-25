/** Paying up front: the merchant checks the proof, the buyer sends it. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import {
  checkA11y, id, merchantRoutes, mockApi, scrollWidth, smallTargets, storePath,
} from './support/merchant';
import { mockApi as mockBuyerApi, ok } from './mock-api';

const proof = { id: id(901), contentType: 'image/jpeg', size: 4000, status: 'menunggu', refusalReason: null, createdAt: '2026-12-07T02:00:00.000Z' };
const item = {
  id: id(701), productId: id(101), unitId: id(501), productName: 'Cabai rawit', unit: 'kg', requestedQuantity: '0.5',
  finalQuantity: '0.5', unitPrice: 60000, estimatedSubtotal: 30000, finalSubtotal: 30000, status: 'tersedia',
  allowSubstitute: false, replacesItemId: null, approval: null,
};
const merchantOrder = apiSchema.merchantOrder.parse({
  id: id(801), number: '12', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null, delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 }, status: 'menunggu_bayar', storeName: 'Lapak Bu Sri', buyerName: 'Bu Narti',
  buyerPhone: '+6281200000001', source: 'web', paymentMethod: 'qris', pickupAt: null, itemPieceCount: null, note: null, estimatedTotal: 30000,
  finalTotal: 30000, pickupCode: null, proofs: [proof], canAcceptDirectly: false, history: [], createdAt: '2026-12-07T01:00:00.000Z',
  items: [{ ...item, unitContent: '1', acceptBlocker: null, availableStock: null }],
});

test('the merchant says the money came in, and the order moves on', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({
    [`GET ${storePath(`/orders/${merchantOrder.id}`)}`]: () => ({ body: merchantOrder }),
    [`POST ${storePath(`/orders/${merchantOrder.id}/payment/accept`)}`]: () => ({ body: { ...merchantOrder, status: 'disiapkan', proofs: [{ ...proof, status: 'diterima' }] } }),
  }));
  await page.goto(`/pedagang/pesanan/${merchantOrder.id}`);
  await expect(page.getByRole('region', { name: 'Bukti bayar' })).toContainText('Perlu dicek');
  await expect(page.getByRole('button', { name: 'Lihat bukti' })).toBeVisible();
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  // The header's back link is the page's own, not part of this panel.
  expect((await smallTargets(page)).filter((t) => !t.name.includes('Kembali'))).toEqual([]);
  await checkA11y(page);
  await page.getByRole('radio', { name: 'QRIS' }).check({ force: true });
  await page.getByRole('button', { name: 'Pembayaran masuk' }).click();
  await expect(page.getByText('Pembayaran dicatat')).toBeVisible();
  expect(calls.filter((c) => c.method === 'POST').map((c) => c.body)).toEqual([{ channel: 'qris_di_lapak' }]);
});

test('the merchant says the money did not come in, with a note for the buyer', async ({ page }) => {
  const calls = await mockApi(page, merchantRoutes({
    [`GET ${storePath(`/orders/${merchantOrder.id}`)}`]: () => ({ body: merchantOrder }),
    [`POST ${storePath(`/orders/${merchantOrder.id}/payment/refuse`)}`]: () => ({ body: { ...merchantOrder, proofs: [{ ...proof, status: 'ditolak', refusalReason: 'Jumlah kurang' }] } }),
  }));
  await page.goto(`/pedagang/pesanan/${merchantOrder.id}`);
  await page.getByRole('button', { name: 'Belum masuk' }).click();
  await page.getByLabel('Catatan untuk pembeli').fill('Jumlah kurang');
  await page.getByRole('button', { name: 'Kirim ke pembeli' }).click();
  await expect(page.getByText('Pembeli sudah dikabari')).toBeVisible();
  expect(calls.filter((c) => c.method === 'POST').map((c) => c.body)).toEqual([{ reason: 'Jumlah kurang' }]);
});

test('the buyer sees where to pay, sends proof, and sees it waits for the store', async ({ page }) => {
  const TOKEN = 'a'.repeat(43);
  let order = apiSchema.order.parse({
    id: id(801), number: '12', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null, delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 }, status: 'menunggu_bayar', storeName: 'Lapak Bu Sri', buyerName: 'Bu Narti',
    source: 'web', paymentMethod: 'qris', pickupAt: null, itemPieceCount: null, note: null, estimatedTotal: 30000, finalTotal: 30000, pickupCode: null,
    qris: { payload: '0'.repeat(60), merchantName: 'Lapak Bu Sri' },
    payTo: { bankName: 'BRI', accountNumber: '0123456789', accountHolder: 'Bu Sri' }, proofs: [],
    items: [item], history: [{ status: 'menunggu_bayar', at: '2026-12-07T01:00:00.000Z' }], createdAt: '2026-12-07T01:00:00.000Z',
  });
  const calls = await mockBuyerApi(page, {
    [`GET /v1/orders/${order.id}`]: () => ok(apiSchema.order, order),
    [`POST /v1/orders/${order.id}/proof`]: () => {
      order = { ...order, proofs: [proof as (typeof order.proofs)[number]] };
      return ok(apiSchema.orderProofSaved, { proofId: proof.id }, 201);
    },
  });
  await page.goto(`/pesanan/${order.id}#t=${TOKEN}`);
  const panel = page.getByRole('region', { name: 'Bayar di muka' });
  await expect(panel).toContainText('BRI · 0123456789');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await page.getByLabel('Pilih bukti bayar').setInputFiles({
    name: 'bukti.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 1)]),
  });
  await expect(panel).toContainText('Menunggu dicek pedagang');
  const upload = calls.find((c) => c.key.endsWith('/proof'));
  expect(upload?.body).toMatchObject({ contentType: 'image/jpeg' });
});
