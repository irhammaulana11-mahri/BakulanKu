/** Protecting a store from made-up orders: the buyer confirms the number, the store waits, can block, and sees no-shows. */
import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import { mockApi as mockBuyerApi, ok } from './mock-api';
import { checkA11y, id, merchantRoutes, mockApi, scrollWidth, storePath } from './support/merchant';

const item = {
  id: id(701), productId: id(101), unitId: id(501), productName: 'Cabai rawit', unit: 'kg', requestedQuantity: '0.5',
  finalQuantity: null, unitPrice: 60000, estimatedSubtotal: 30000, finalSubtotal: null, status: 'tersedia',
  allowSubstitute: false, replacesItemId: null, approval: null,
};
const base = {
  id: id(801), number: '12', code: 'BK-7K3M9Q', phoneConfirmed: false, messageStatus: null, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null, delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 }, status: 'baru', storeName: 'Lapak Bu Sri', buyerName: 'Bu Narti',
  source: 'web', paymentMethod: 'bayar_saat_ambil', pickupAt: null, itemPieceCount: null, note: null, estimatedTotal: 30000, finalTotal: null, pickupCode: null,
  proofs: [], history: [{ status: 'baru', at: '2026-12-07T01:00:00.000Z' }], createdAt: '2026-12-07T01:00:00.000Z',
};

test('the buyer confirms the number from the order link', async ({ page }) => {
  const TOKEN = 'a'.repeat(43);
  let order = apiSchema.order.parse({ ...base, qris: null, payTo: null, items: [item] });
  const calls = await mockBuyerApi(page, {
    [`GET /v1/orders/${order.id}`]: () => ok(apiSchema.order, order),
    [`POST /v1/orders/${order.id}/resend-confirmation`]: () => ok(apiSchema.confirmationResent, { resendAfterSeconds: 60, remaining: 2 }),
    [`POST /v1/orders/${order.id}/confirm-phone`]: () => { order = { ...order, phoneConfirmed: true }; return ok(apiSchema.order, order); },
  });
  await page.goto(`/pesanan/${order.id}#t=${TOKEN}&c=${'b'.repeat(43)}`);
  const panel = page.getByRole('region', { name: 'Konfirmasi pesanan' });
  await expect(panel).toContainText('batal sendiri dalam 60 menit');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await checkA11y(page);
  await page.getByRole('button', { name: 'Kirim ulang pesan ke WhatsApp' }).click();
  await expect(panel.getByRole('status')).toContainText('Pesan dikirim ulang');
  await expect(panel.getByRole('button', { name: /Kirim ulang pesan \(\d+ detik\)/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Ya, ini pesanan saya' }).click();
  await expect(panel).toHaveCount(0);
  expect(calls.some((c) => c.key.endsWith('/confirm-phone'))).toBe(true);
});

test('the store waits for an unconfirmed order, and can block the number', async ({ page }) => {
  const order = apiSchema.merchantOrder.parse({
    ...base, buyerPhone: '+6281200000001', canAcceptDirectly: false, items: [{ ...item, unitContent: '1', acceptBlocker: null, availableStock: null }],
  });
  const calls = await mockApi(page, merchantRoutes({
    [`GET ${storePath(`/orders/${order.id}`)}`]: () => ({ body: order }),
    [`POST ${storePath('/blocked-numbers')}`]: () => ({ status: 201, body: { id: id(990), phone: '+6281200000001', reason: 'Diblokir dari pesanan', createdAt: '2026-12-07T02:00:00.000Z' } }),
  }));
  await page.goto(`/pedagang/pesanan/${order.id}`);
  const notice = page.getByRole('region', { name: 'Nomor belum dikonfirmasi' });
  await expect(notice).toContainText('Pesanan belum bisa diterima');
  await expect(page.getByRole('button', { name: /Konfirmasi harga|Terima/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Blokir nomor ini' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Ya, blokir nomor' }).click();
  await expect(page.getByRole('button', { name: 'Nomor sudah diblokir' })).toBeVisible();
  expect(calls.filter((c) => c.method === 'POST').map((c) => c.body)).toEqual([{ phone: '+6281200000001', reason: 'Diblokir dari pesanan' }]);
});

test('the store sees a message that did not arrive, and sends it again', async ({ page }) => {
  let order = apiSchema.merchantOrder.parse({
    ...base, phoneConfirmed: true, messageStatus: 'gagal', buyerPhone: '+6281200000001', canAcceptDirectly: true, items: [{ ...item, unitContent: '1', acceptBlocker: null, availableStock: null }],
  });
  const calls = await mockApi(page, merchantRoutes({
    [`GET ${storePath(`/orders/${order.id}`)}`]: () => ({ body: order }),
    [`POST ${storePath(`/orders/${order.id}/resend-message`)}`]: () => { order = { ...order, messageStatus: null }; return { body: order }; },
  }));
  await page.goto(`/pedagang/pesanan/${order.id}`);
  const box = page.getByRole('region', { name: 'Pesan belum terkirim' });
  await expect(box).toContainText('Pesan belum sampai ke pembeli');
  expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
  await checkA11y(page);
  await box.getByRole('button', { name: 'Kirim ulang pesan' }).click();
  await expect(box).toHaveCount(0);
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
});
