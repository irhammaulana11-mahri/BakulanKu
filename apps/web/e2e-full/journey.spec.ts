/**
 * T27: a stall's first day, through the real API, database and worker. Each test continues where the previous one
 * stopped: sign-up → approval → goods and prices → orders (weighed, packaged, substitute) → pickup → cash book.
 */
import { expect, test, type Page } from '@playwright/test';
import { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_TOTP_KEY } from './environment';
import { authenticatorCode, phone, signIn, whatsApp } from './helpers';

test.describe.configure({ mode: 'serial' });

const MERCHANT = '+6281200000002';
const STORE = 'Lapak Uji Sri';
const SLUG = 'lapak-uji-sri';
let admin: Page;
let merchant: Page;

test.beforeAll(async ({ browser }) => {
  admin = await phone(browser);
  merchant = await phone(browser);
});

async function addGoods(page: Page, goods: { kind: RegExp; name: string; unit?: string; price: string; stock?: string }) {
  await page.goto('/pedagang/produk/baru');
  await page.getByRole('radio', { name: goods.kind }).check();
  await page.getByLabel('Nama barang').fill(goods.name);
  if (goods.unit) await page.getByRole('radio', { name: goods.unit, exact: true }).check();
  await page.getByLabel(/Harga (jual|hari ini) per/).fill(goods.price);
  if (goods.stock) await page.getByLabel('Stok awal').fill(goods.stock);
  await page.getByRole('button', { name: 'Simpan barang' }).click();
  await expect(page).toHaveURL(/\/pedagang\/produk(\/(?!baru)[^/]+)?$/);
}

/** A new buyer adds goods and sends the order; returns the buyer's phone on the order status page. */
async function order(page: Page, buyer: { name: string; number: string }, add: (page: Page) => Promise<void>, swappable = false) {
  await page.goto(`/${SLUG}`);
  await expect(page.getByRole('heading', { level: 1, name: STORE })).toBeVisible();
  await add(page);
  await page.getByRole('button', { name: /Lihat keranjang/ }).click();
  if (swappable) await page.getByRole('switch', { name: 'Boleh diganti merek lain' }).check();
  await page.getByRole('button', { name: 'Lanjut isi data pemesan' }).click();
  await page.getByLabel('Nama Anda').fill(buyer.name);
  await page.getByLabel('Nomor WhatsApp').fill(buyer.number);
  await page.getByRole('button', { name: 'Kirim pesanan' }).click();
  await page.getByRole('link', { name: 'Lihat status pesanan' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /#/ })).toBeVisible();
}

const goodsCard = (page: Page, name: string) => page.getByRole('article').filter({ hasText: name });

/** The merchant's newest order from this buyer, opened from the board. */
async function openOrder(page: Page, tab: RegExp, buyer: string) {
  await page.goto('/pedagang/pesanan');
  await page.getByRole('button', { name: tab }).click();
  await page.getByRole('listitem').filter({ hasText: buyer }).getByRole('link').first().click();
}

/** Accepted order → being prepared → ready → handed over against the code on the buyer's phone. */
async function prepareAndHandOver(buyerPage: Page, buyer: string) {
  await openOrder(merchant, /Disiapkan/, buyer);
  await merchant.getByRole('button', { name: 'Mulai siapkan' }).click();
  await merchant.getByRole('button', { name: 'Tandai siap' }).click();
  await expect(merchant.getByText('Minta kode ambil 4 angka dari pembeli')).toBeVisible();

  await buyerPage.reload();
  const code = (await buyerPage.getByText(/^\d{4}$/).textContent())!;

  await merchant.goto('/pedagang/pesanan/ambil');
  await merchant.getByLabel('Kode dari HP pembeli').fill(code);
  await merchant.getByRole('radio', { name: 'Tunai' }).check();
  await merchant.getByRole('button', { name: 'Sudah dibayar, serahkan' }).click();
  await expect(merchant.getByRole('button', { name: 'Kode berikutnya' })).toBeVisible();
}

test('a merchant signs up and the admin approves the stall', async () => {
  await merchant.goto('/daftar');
  await merchant.getByLabel('Nama Anda').fill('Sri Uji');
  await merchant.getByLabel('Nomor WhatsApp').fill(MERCHANT);
  await merchant.getByLabel('Nama toko').fill(STORE);
  await merchant.getByLabel('Pasar').selectOption({ label: 'Pasar Uji (Purwokerto)' });
  await merchant.getByLabel('Jenis dagangan').selectOption({ label: 'Sayur dan buah' });
  await merchant.getByRole('button', { name: 'Kirim kode ke WhatsApp' }).click();
  await expect(merchant.getByText('Langkah 2 dari 3')).toBeVisible();
  await merchant.getByLabel('Kode 6 angka').fill(await whatsApp(MERCHANT, /Kode pendaftaran BakulanKu: (\d{6})/));
  await merchant.getByRole('button', { name: 'Verifikasi' }).click();
  await expect(merchant.getByRole('heading', { name: 'Menunggu verifikasi' })).toBeVisible();

  // The admin signs in with e-mail, password and authenticator code on its own page: no phone number, no WhatsApp code.
  await admin.goto('/admin/masuk');
  await admin.getByLabel('Surel').fill(ADMIN_EMAIL);
  await admin.getByLabel('Kata sandi').fill(ADMIN_PASSWORD);
  await admin.getByLabel('Kode authenticator').fill(authenticatorCode(ADMIN_TOTP_KEY));
  await admin.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.getByRole('button', { name: new RegExp(STORE) }).click();
  await admin.getByLabel('Link toko').fill(SLUG);
  await admin.getByRole('button', { name: 'Setujui', exact: true }).click();
  await expect(admin.getByText(`${STORE} disetujui.`)).toBeVisible();
  await whatsApp(MERCHANT, /\/pedagang/);
});

test('the merchant signs in and fills the stall', async () => {
  await signIn(merchant, MERCHANT);
  await addGoods(merchant, { kind: /Timbang/, name: 'Cabai rawit', price: '60000' });
  await addGoods(merchant, { kind: /Kemasan/, name: 'Sabun Lama', unit: 'pcs', price: '4000', stock: '10' });
  await addGoods(merchant, { kind: /Kemasan/, name: 'Sabun Baru', unit: 'pcs', price: '4500', stock: '10' });

  await merchant.goto('/pedagang/produk/harga');
  await expect(merchant.getByRole('heading', { level: 1, name: 'Harga hari ini' })).toBeVisible();
  await expect(merchant.getByLabel('Harga Cabai rawit hari ini, per kg')).toHaveValue('60.000');
});

test('weighed goods: order, confirm the weight, hand over', async ({ browser }) => {
  const buyer = await phone(browser);
  await order(buyer, { name: 'Bu Rina', number: '081300000003' }, async (page) => {
    await goodsCard(page, 'Cabai rawit').getByRole('button', { name: '½ kg' }).click();
  });

  await openOrder(merchant, /Baru/, 'Bu Rina');
  await merchant.getByLabel('Hasil timbang').fill('0,55');
  await merchant.getByRole('button', { name: 'Kirim total ke Bu Rina' }).click();
  await expect(merchant.getByText('Total sudah dikirim ke pembeli.')).toBeVisible();
  await whatsApp('+6281300000003', /Rp33\.000/);

  await prepareAndHandOver(buyer, 'Bu Rina');
  await buyer.reload();
  await expect(buyer.getByText('Selesai').first()).toBeVisible();
});

test('packaged goods: one tap to accept, then hand over', async ({ browser }) => {
  const buyer = await phone(browser);
  await order(buyer, { name: 'Pak Joko', number: '081300000004' }, async (page) => {
    await goodsCard(page, 'Sabun Lama').getByRole('button', { name: 'Tambah ke keranjang' }).click();
  });

  await merchant.goto('/pedagang/pesanan');
  await merchant.getByRole('listitem').filter({ hasText: 'Pak Joko' }).getByRole('button', { name: 'Terima' }).click();
  await expect(merchant.getByRole('button', { name: /Disiapkan 1/ })).toBeVisible();
  await prepareAndHandOver(buyer, 'Pak Joko');
});

test('substitute: the merchant offers another brand and the buyer agrees', async ({ browser }) => {
  const buyer = await phone(browser);
  await order(buyer, { name: 'Bu Narti', number: '081300000005' }, async (page) => {
    await goodsCard(page, 'Sabun Lama').getByRole('button', { name: 'Tambah ke keranjang' }).click();
  }, true);

  await openOrder(merchant, /Baru/, 'Bu Narti');
  // Stock covers the order, so the merchant has to say that something is missing first.
  await merchant.getByRole('button', { name: 'Ada barang habis? Ubah dulu' }).click();
  await merchant.getByRole('radio', { name: 'Ganti' }).click();
  const picker = merchant.getByRole('dialog', { name: 'Pilih pengganti' });
  await picker.getByRole('button', { name: /Sabun Baru/ }).click();
  await merchant.getByRole('button', { name: 'Kirim tawaran ke Bu Narti' }).click();
  await expect(merchant.getByText('Menunggu jawaban pembeli', { exact: true })).toBeVisible();

  await buyer.reload();
  await buyer.getByRole('button', { name: 'Setuju ganti' }).click();
  await expect(buyer.getByText('Pengganti disetujui')).toBeVisible();
  await prepareAndHandOver(buyer, 'Bu Narti');
});

test('the cash book shows the three sales, and an expense can be recorded and voided', async () => {
  // Rp33.000 + Rp4.000 + Rp4.500
  await merchant.goto('/pedagang/kas');
  const sales = merchant.getByText('Rp41.500').first();
  await expect(sales).toBeVisible();

  await merchant.getByRole('button', { name: 'Catat pengeluaran' }).click();
  const sheet = merchant.locator('dialog[open]');
  await sheet.getByRole('radio', { name: 'Retribusi' }).check();
  await sheet.getByLabel('Nominal pengeluaran').fill('5000');
  await sheet.getByRole('button', { name: 'Simpan pengeluaran' }).click();
  await expect(sheet).toBeHidden();
  await expect(merchant.getByText('Rp36.500').first()).toBeVisible();

  await merchant.getByRole('radio', { name: 'Pengeluaran' }).check();
  await merchant.getByRole('button', { name: 'Batalkan' }).click();
  await sheet.getByLabel('Alasan pembatalan').fill('Salah catat');
  await sheet.getByRole('button', { name: 'Ya, batalkan pengeluaran' }).click();
  // Voiding is a sensitive action (rule 4): the owner confirms with a real code sent through the worker (W-17d).
  const confirm = merchant.locator('dialog[open]', { hasText: 'Konfirmasi dulu' });
  await confirm.getByLabel('Kode 6 angka').fill(await whatsApp(MERCHANT, /Kode konfirmasi aksi di BakulanKu: (\d{6})/));
  await confirm.getByRole('button', { name: 'Konfirmasi' }).click();
  await expect(merchant.getByText('Dibatalkan')).toBeVisible();
  // Money out is back to nothing, so what is left over equals the sales again.
  await expect(merchant.getByText('Rp36.500')).toHaveCount(0);
  await expect(sales).toBeVisible();
});
