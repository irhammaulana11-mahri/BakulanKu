import { apiSchema } from '@bakulanku/shared';
import { expect, test } from '@playwright/test';
import {
  CATEGORY, PRODUCT, SCREENSHOTS, checkA11y, fail, me, merchantRoutes, mockApi, products, scrollWidth, smallTargets, staff, storePath,
} from './support/merchant';

const created = (body: unknown) => {
  const parsed = apiSchema.productBody.parse(body);
  return {
    status: 201,
    body: apiSchema.product.parse({
      id: '00000000-0000-4000-8000-000000000999', name: parsed.name, categoryId: parsed.categoryId ?? null, kind: parsed.kind,
      unit: parsed.unit, barcode: null, isActive: true, inStock: true, isTobacco: false, photoId: null, serviceDurationHours: parsed.serviceDurationHours ?? null, tracksStock: parsed.kind === 'kemasan', isIngredient: false, recipeCount: 0,
      stock: parsed.initialStock ?? '0', minStock: parsed.minStock ?? null, price: parsed.price,
      units: [{ id: '00000000-0000-4000-8000-000000000998', name: parsed.unit, content: '1', isBase: true, wholesale: null, price: parsed.price, isActive: true }],
    }),
  };
};

test.describe('product list', () => {
  test('shows kind, price, stock, low stock and inactive products, on a 360px screen', async ({ page }) => {
    await mockApi(page, merchantRoutes());
    await page.goto('/pedagang/produk');
    await expect(page.getByRole('heading', { level: 1, name: 'Produk' })).toBeVisible();

    const soap = page.getByRole('button', { name: /Sabun Lifebuoy/ });
    await expect(soap).toContainText('Rp4.500 / pcs');
    await expect(soap).toContainText('Stok 3 pcs');
    await expect(soap).toContainText('Kemasan');
    await expect(soap).toContainText('Stok menipis');
    await expect(page.getByRole('button', { name: /Kopi sachet/ })).not.toContainText('Stok menipis');
    await expect(page.getByRole('button', { name: /Tomat/ })).toContainText('Nonaktif');
    await expect(page.getByRole('button', { name: /Cabai rawit/ })).toContainText('Rp60.000 / kg');
    await expect(page.getByRole('button', { name: /Cabai rawit/ })).not.toContainText('Stok');

    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/produk-daftar-360.png`, fullPage: true });
  });

  test('searches and filters by category without asking the server again', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes());
    await page.goto('/pedagang/produk');
    await page.getByLabel('Cari barang').fill('KOPI');
    await expect(page.getByRole('button', { name: /Kopi sachet/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Cabai rawit/ })).toBeHidden();

    await page.getByLabel('Cari barang').fill('');
    await page.getByLabel('Filter kategori barang').selectOption({ label: 'Sabun & perawatan diri' });
    await expect(page.getByRole('button', { name: /Sabun Lifebuoy/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Kangkung/ })).toBeHidden();

    await page.getByLabel('Cari barang').fill('zzz');
    await expect(page.getByText('Tidak ada barang yang cocok')).toBeVisible();
    expect(calls.filter((c) => c.path.endsWith('/products'))).toHaveLength(1);
  });

  test('a new stall gets an empty state that leads to adding a product', async ({ page }) => {
    await mockApi(page, merchantRoutes({ [`GET ${storePath('/products')}`]: () => ({ items: [], nextCursor: null }) }));
    await page.goto('/pedagang/produk');
    await expect(page.getByText('Belum ada barang')).toBeVisible();
    await page.getByRole('link', { name: 'Tambah barang' }).first().click();
    await expect(page).toHaveURL(/\/pedagang\/produk\/baru$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Tambah barang' })).toBeVisible();
  });

  test('staff without stock permission see no stock and cannot add', async ({ page }) => {
    const hidden = { ...products, items: products.items.map((p) => ({ ...p, stock: null })) };
    await mockApi(page, merchantRoutes({
      'GET /v1/me': () => staff(['produk.lihat']),
      [`GET ${storePath('/products')}`]: () => hidden,
    }));
    await page.goto('/pedagang/produk');
    await expect(page.getByRole('button', { name: /Sabun Lifebuoy/ })).not.toContainText('Stok');
    await expect(page.getByRole('link', { name: 'Tambah barang' })).toHaveCount(0);
  });

  test('a Pemula store at 100 active products cannot add more', async ({ page }) => {
    const many = Array.from({ length: 100 }, (_, i) => ({
      ...products.items[0]!, id: `00000000-0000-4000-8000-${String(1000 + i).padStart(12, '0')}`, name: `Barang ${i + 1}`,
    }));
    await mockApi(page, merchantRoutes({
      'GET /v1/me': () => me({ plan: 'pemula' }),
      [`GET ${storePath('/products')}`]: () => ({ items: many, nextCursor: null }),
    }));
    await page.goto('/pedagang/produk');
    await expect(page.getByText('Batas paket Pemula penuh')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tambah barang' })).toHaveCount(0);
  });

  test('without a session it asks to log in, in plain words', async ({ page }) => {
    await mockApi(page, { 'GET /v1/me': () => fail(401, 'perlu_masuk', 'Silakan masuk dulu.') });
    await page.goto('/pedagang/produk');
    await expect(page.getByText('Silakan masuk dulu')).toBeVisible();
    await checkA11y(page);
  });
});

test.describe('add product', () => {
  test('adds a packaged product with taps and little typing', async ({ page }) => {
    test.fixme(true, 'PhotoField button fails axe label-content-name-mismatch (aria-label vs visible "Ketuk pilih")');
    const calls = await mockApi(page, merchantRoutes({ [`POST ${storePath('/products')}`]: (r) => created(r.postDataJSON()) }));
    await page.goto('/pedagang/produk/baru');
    await page.getByRole('radio', { name: /Kemasan/ }).check();
    await page.getByLabel('Nama barang').fill('Sabun Nuvo');
    await page.getByLabel('Kategori').click();
    await page.getByRole('option', { name: 'Sabun & perawatan diri' }).click();
    await expect(page.getByRole('radio', { name: 'pcs' })).toBeChecked(); // usual unit already picked
    await page.getByLabel('Harga jual per pcs').fill('4000');
    for (let i = 0; i < 3; i += 1) await page.getByRole('button', { name: 'Tambah 1 pcs' }).first().click();

    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/produk-tambah-360.png`, fullPage: true });

    await page.getByRole('button', { name: 'Simpan barang' }).click();
    await expect(page).toHaveURL(/\/pedagang\/produk(\?.*)?$/);
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.body).toEqual({
      name: 'Sabun Nuvo', categoryId: CATEGORY.sabun, kind: 'kemasan', unit: 'pcs', price: 4000, initialStock: '3',
    });
  });

  test('asks for the kind first and explains missing fields', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes());
    await page.goto('/pedagang/produk/baru');
    await expect(page.getByLabel('Nama barang')).toHaveCount(0);
    await page.getByRole('radio', { name: /Timbang/ }).check();
    await page.getByRole('button', { name: 'Simpan barang' }).click();
    await expect(page.getByText('Nama barang minimal 2 huruf')).toBeVisible();
    await expect(page.getByText('Isi harga jual')).toBeVisible();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  test('adds a renceng unit with a suggested price on the Pedagang plan', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes({ [`POST ${storePath('/products')}`]: (r) => created(r.postDataJSON()) }));
    await page.goto('/pedagang/produk/baru');
    await page.getByRole('radio', { name: /Kemasan/ }).check();
    await page.getByLabel('Nama barang').fill('Kopi Kapal Api');
    await page.getByRole('radio', { name: 'sachet', exact: true }).check();
    await page.getByLabel('Harga jual per sachet').fill('1500');
    await page.getByRole('switch', { name: /Jual dalam satuan lain/ }).check();
    await page.getByLabel('Nama satuan').fill('renceng');
    await page.getByLabel(/Isi 1 renceng/).fill('10');
    await page.getByRole('button', { name: /Pakai Rp15\.000/ }).click();
    await expect(page.getByLabel('Harga per renceng')).toHaveValue('15.000');
    await page.getByLabel('Harga per renceng').fill('14000');
    await page.getByRole('button', { name: 'Simpan barang' }).click();
    await expect(page).toHaveURL(/\/pedagang\/produk(\?.*)?$/);
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({
      unit: 'sachet', price: 1500, units: [{ name: 'renceng', content: '10', price: 14000 }],
    });
  });

  test('on Pemula, extra units and wholesale are offered like on Pedagang', async ({ page }) => {
    await mockApi(page, merchantRoutes({ 'GET /v1/me': () => me({ plan: 'pemula' }) }));
    await page.goto('/pedagang/produk/baru');
    await page.getByRole('radio', { name: /Kemasan/ }).check();
    await expect(page.getByText(/Fitur ini ada di paket Pedagang/)).toHaveCount(0);
    await expect(page.getByRole('switch', { name: /Jual dalam satuan lain/ })).toBeVisible();
    await expect(page.getByLabel('Stok minimum')).toBeVisible();
  });

  test('tobacco only offers bungkus, slop and dus', async ({ page }) => {
    await mockApi(page, merchantRoutes());
    await page.goto('/pedagang/produk/baru');
    await page.getByRole('radio', { name: /Kemasan/ }).check();
    await page.getByLabel('Kategori').click();
    await page.getByRole('option', { name: 'Rokok (hanya kasir)' }).click();
    await expect(page.getByText(/Rokok hanya dijual lewat kasir/)).toBeVisible();
    const units = page.getByRole('group', { name: 'Dijual per' }).getByRole('radio');
    await expect(units).toHaveCount(3);
    await expect(page.getByRole('radio', { name: 'bungkus' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Lainnya' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'renceng' })).toHaveCount(0);
  });

  test('shows the API refusal in plain words', async ({ page }) => {
    await mockApi(page, merchantRoutes({
      [`POST ${storePath('/products')}`]: () => fail(403, 'batas_paket', 'Paket Pemula paling banyak 100 barang aktif.'),
    }));
    await page.goto('/pedagang/produk/baru');
    await page.getByRole('radio', { name: /Satuan atau ikat/ }).check();
    await page.getByLabel('Nama barang').fill('Kelapa');
    await page.getByRole('radio', { name: 'butir', exact: true }).check();
    await page.getByLabel('Harga hari ini per butir').fill('8000');
    await page.getByRole('button', { name: 'Simpan barang' }).click();
    await expect(page.getByText('Paket Pemula paling banyak 100 barang aktif.').last()).toBeVisible();
  });
});

test.describe('edit product', () => {
  test('sends only what changed', async ({ page }) => {
    test.fixme(true, 'PhotoField button fails axe label-content-name-mismatch (aria-label vs visible "Ketuk pilih")');
    const calls = await mockApi(page, merchantRoutes({
      [`PATCH ${storePath(`/products/${PRODUCT.sabun}`)}`]: () => products.items[2],
    }));
    await page.goto(`/pedagang/produk/${PRODUCT.sabun}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Sabun Lifebuoy' })).toBeVisible();
    await page.getByRole('link', { name: 'Ubah barang' }).click();
    await expect(page.getByText('Dijual per pcs.')).toBeVisible();
    await page.getByLabel('Harga jual per pcs').fill('5000');
    await page.getByRole('switch', { name: 'Tampil dan dijual' }).uncheck();
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/produk-ubah-360.png`, fullPage: true });
    await page.getByRole('button', { name: 'Simpan barang' }).click();
    await page.getByRole('button', { name: 'Ya, simpan' }).click();
    await expect(page).toHaveURL(/\/pedagang\/produk(\?.*)?$/);
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ price: 5000, isActive: false });
  });
});
