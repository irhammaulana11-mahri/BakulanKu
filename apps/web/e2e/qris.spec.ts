/** Feature 7, option A: the merchant's own QRIS (set, refuse the wrong kind, remove) and what a buyer sees of it. */
import { apiSchema, crc16 } from '@bakulanku/shared';
import { expect, test, type Request } from '@playwright/test';
import { ok, mockApi, uuid } from './mock-api';
import { merchantRoutes, mockApi as mockMerchant, staff, storePath } from './support/merchant';

const tlv = (tag: string, value: string) => `${tag}${String(value.length).padStart(2, '0')}${value}`;
function qris(options: { initiation?: string; name?: string } = {}) {
  const body = tlv('00', '01') + tlv('01', options.initiation ?? '11')
    + tlv('26', tlv('00', 'ID.CO.QRIS.WWW') + tlv('01', 'ID1234567890') + tlv('02', '93600000000000000000'))
    + tlv('52', '5411') + tlv('53', '360') + tlv('58', 'ID') + tlv('59', options.name ?? 'WARUNG BU SRI') + tlv('60', 'BANDUNG') + '6304';
  return body + crc16(body);
}
const EMPTY = { configured: false, merchantName: null, payload: null, updatedAt: null };

test('the owner pastes a QRIS, is shown its name, saves it, and can remove it', async ({ page }) => {
  let sent: unknown;
  let current: object = EMPTY;
  await mockMerchant(page, merchantRoutes({
    [`GET ${storePath('/qris')}`]: () => current,
    [`PUT ${storePath('/qris')}`]: (request: Request) => {
      sent = request.postDataJSON();
      current = { configured: true, merchantName: 'WARUNG BU SRI', payload: qris(), updatedAt: '2026-12-10T03:00:00.000Z' };
      return current;
    },
    [`DELETE ${storePath('/qris')}`]: () => { current = EMPTY; return { status: 204 }; },
  }));
  await page.goto('/pedagang/lainnya');
  await page.getByRole('tab', { name: 'Pembayaran' }).click();
  const section = page.getByRole('region', { name: 'QRIS toko' });
  await expect(section.getByText(/Belum ada QRIS statis yang terpasang/)).toBeVisible();
  await section.getByRole('button', { name: 'Pasang QRIS' }).click();

  const drawer = page.getByRole('dialog', { name: /QRIS toko/i });
  await drawer.getByLabel('Atau tempel kode QRIS').fill(qris({ initiation: '12' }));
  await expect(drawer.getByText(/QRIS dengan nominal tertentu/)).toBeVisible();
  await drawer.getByLabel('Atau tempel kode QRIS').fill('bukan qris');
  await expect(drawer.getByText(/tidak terbaca/)).toBeVisible();
  await drawer.getByLabel('Atau tempel kode QRIS').fill(qris());
  await expect(drawer.getByText('Nama merchant terbaca: WARUNG BU SRI. Pastikan sesuai dengan toko Anda.')).toBeVisible();
  await drawer.getByRole('button', { name: 'Simpan QRIS' }).click();

  await expect(section.getByRole('status').filter({ hasText: 'QRIS toko disimpan.' })).toBeVisible();
  expect(sent).toEqual({ payload: qris() });
  await expect(section.getByRole('img', { name: 'QRIS WARUNG BU SRI' })).toBeVisible();
  await expect(section.getByText(/Belum tersedia konfirmasi pembayaran otomatis/)).toBeVisible();

  await section.getByRole('button', { name: 'Hapus QRIS' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Ya, hapus QRIS' }).click();
  await expect(section.getByText('QRIS dihapus. Pembeli tidak lagi melihatnya.')).toBeVisible();
});

test('an employee sees the QRIS but has no buttons to change it', async ({ page }) => {
  await mockMerchant(page, merchantRoutes({ 'GET /v1/me': () => staff(['pesanan.lihat', 'toko.pengaturan']), [`GET ${storePath('/qris')}`]: () => EMPTY }));
  await page.goto('/pedagang/lainnya');
  await expect(page.getByRole('heading', { name: 'Pengaturan & Lainnya' })).toBeVisible();
  await page.getByRole('tab', { name: 'Pembayaran' }).click();
  const section = page.getByRole('region', { name: 'QRIS toko' });
  await expect(section.getByText(/Belum ada QRIS statis yang terpasang/)).toBeVisible();
  await expect(section.getByRole('button')).toHaveCount(0);
});

test('a buyer whose order has no QRIS to show does not see the card', async ({ page }) => {
  const id = uuid(502);
  const order = apiSchema.order.parse({
    id, number: 'BK-2', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null, delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 }, status: 'baru', storeName: 'Lapak Bu Siti', buyerName: 'Pak Budi', source: 'web', paymentMethod: 'bayar_saat_ambil',
    pickupAt: null, itemPieceCount: null, note: null, estimatedTotal: 39000, finalTotal: null, pickupCode: null, qris: null, payTo: null, proofs: [],
    items: [], history: [{ status: 'baru', at: '2026-12-08T02:00:00.000Z' }], createdAt: '2026-12-08T02:00:00.000Z',
  });
  await mockApi(page, { [`GET /v1/orders/${id}`]: () => ok(apiSchema.order, order) });
  await page.goto(`/pesanan/${id}#t=token-rahasia-pembeli`);
  await expect(page.getByText('Rp39.000').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'QRIS Toko' })).toHaveCount(0);
});

test('a buyer with a settled order sees the store QRIS and the amount to type, without a claim of automatic confirmation', async ({ page }) => {
  const id = uuid(501);
  const order = apiSchema.order.parse({
    id, number: 'BK-1', code: 'BK-7K3M9Q', phoneConfirmed: true, storeSlug: 'toko-uji', parent: null, addOns: [], canAddOn: false, review: null, delivery: { method: 'ambil_sendiri', address: null, latitude: null, longitude: null, distanceKm: null, fee: 0 }, status: 'siap_diambil', storeName: 'Lapak Bu Siti', buyerName: 'Pak Budi', source: 'web', paymentMethod: 'bayar_saat_ambil',
    pickupAt: null, itemPieceCount: null, note: null, estimatedTotal: 39000, finalTotal: 39000, pickupCode: '7391', qris: { payload: qris(), merchantName: 'WARUNG BU SRI' }, payTo: null, proofs: [],
    items: [], history: [{ status: 'baru', at: '2026-12-08T02:00:00.000Z' }, { status: 'siap_diambil', at: '2026-12-08T02:30:00.000Z' }], createdAt: '2026-12-08T02:00:00.000Z',
  });
  await mockApi(page, { [`GET /v1/orders/${id}`]: () => ok(apiSchema.order, order) });
  await page.goto(`/pesanan/${id}#t=token-rahasia-pembeli`);
  const card = page.getByRole('heading', { name: 'QRIS Toko' }).locator('..');
  await expect(card.getByRole('img', { name: 'QRIS WARUNG BU SRI' })).toBeVisible();
  await expect(card.getByText(/ketik nominal Rp39\.000/)).toBeVisible();
  await expect(card.getByText(/Ini QRIS milik pedagang/)).toBeVisible();
});
