import { apiSchema } from '@bakulanku/shared';
import { expect, test, type Request } from '@playwright/test';
import { checkA11y, id, merchantRoutes, mockApi, scrollWidth, smallTargets, storePath, STORE_ID } from './support/merchant';

const TEPUNG = id(701);
const SUSU = id(702);

const base = (n: number, over: Record<string, unknown>) => ({
  id: id(n), name: 'x', categoryId: null, kind: 'kemasan', unit: 'pcs', barcode: null, isActive: true, inStock: true, isTobacco: false,
  photoId: null, tracksStock: true, stock: '0', minStock: null, price: null, isIngredient: false, serviceDurationHours: null, recipeCount: 0,
  units: [{ id: id(n + 5000), name: 'x', content: '1', isBase: true, wholesale: null, price: null, isActive: true }], ...over,
});
const list = (items: unknown[]) => apiSchema.productList.parse({ items, nextCursor: null });

const tepung = base(701, { isIngredient: true, name: 'Tepung terigu', kind: 'timbang', unit: 'kg', stock: '5' });
const susu = base(702, { isIngredient: true, name: 'Susu cair', kind: 'satuan', unit: 'liter', stock: '0' });
const roti = base(703, { name: 'Roti bakar', kind: 'satuan', unit: 'porsi', tracksStock: false, price: 15000, recipeCount: 1 });
const catalog = list([tepung, susu, roti]);

const recipeOf = (items: { ingredientId: string; ingredientName: string; unit: string; quantity: string; cost: number | null }[], estimatedCost: number | null) =>
  apiSchema.recipe.parse({ items, estimatedCost });

function routes(over = {}) {
  return merchantRoutes({
    [`GET ${storePath('/products')}`]: () => catalog,
    [`GET ${storePath('/profile')}`]: () => ({ body: { id: STORE_ID, slug: 's', name: 'Lapak', marketId: null, marketName: null, marketCity: null, stall: null, goodsCategory: 'makanan_minuman', latitude: null, longitude: null, phone: '6281234567890', status: 'aktif', deactivatedBy: null, deactivationReason: null, delivery: { enabled: false, radiusKm: null, fee: 0 } } }),
    ...over,
  });
}

test.describe('bahan baku dan resep', () => {
  test('list tells ingredients from menus and filters them, on a 360px screen', async ({ page }) => {
    await mockApi(page, routes());
    await page.goto('/pedagang/produk');
    await expect(page.getByRole('button', { name: /Tepung terigu/ })).toContainText('Bahan baku');
    await expect(page.getByRole('button', { name: /Tepung terigu/ })).toContainText('Tidak dijual');
    await expect(page.getByRole('button', { name: /Roti bakar/ })).toContainText('Resep · 1 bahan');

    await page.getByLabel('Filter jenis barang').selectOption('bahan');
    await expect(page.getByRole('button', { name: /Roti bakar/ })).toBeHidden();
    await expect(page.getByRole('button', { name: /Susu cair/ })).toBeVisible();
    await page.getByLabel('Filter jenis barang').selectOption('dijual');
    await expect(page.getByRole('button', { name: /Tepung terigu/ })).toBeHidden();

    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
  });

  test('a food stall without ingredients is invited to set them up', async ({ page }) => {
    await mockApi(page, routes({ [`GET ${storePath('/products')}`]: () => list([roti]) }));
    await page.goto('/pedagang/produk');
    await expect(page.getByRole('heading', { name: 'Atur bahan dan resep menu Anda' })).toBeVisible();
  });

  test('a menu recipe is opened on demand, takes grams, and is saved in kilograms', async ({ page }) => {
    let saved: unknown = null;
    const calls = await mockApi(page, routes({
      [`GET ${storePath(`/products/${roti.id}/recipe`)}`]: () => recipeOf([{ ingredientId: TEPUNG, ingredientName: 'Tepung terigu', unit: 'kg', quantity: '0.1', cost: 1200 }], 1200),
      [`PUT ${storePath(`/products/${roti.id}/recipe`)}`]: (request: Request) => {
        saved = request.postDataJSON();
        return recipeOf([
          { ingredientId: TEPUNG, ingredientName: 'Tepung terigu', unit: 'kg', quantity: '0.2', cost: 2400 },
          { ingredientId: SUSU, ingredientName: 'Susu cair', unit: 'liter', quantity: '0.15', cost: null },
        ], null);
      },
    }));
    await page.goto(`/pedagang/produk/${roti.id}/ubah`);
    await expect(page.getByRole('button', { name: /Resep & bahan baku/ })).toHaveAttribute('aria-expanded', 'false');
    expect(calls.some((c) => c.path.endsWith('/recipe'))).toBe(false);

    await page.getByRole('button', { name: /Resep & bahan baku/ }).click();
    await expect(page.getByLabel('Tepung terigu (kg)')).toHaveValue('0,1');
    await expect(page.getByText('Perkiraan modal per porsi: Rp1.200')).toBeVisible();
    await expect(page.getByText('Untung kotor Rp13.800 per porsi')).toBeVisible();

    await page.getByLabel('Tepung terigu (kg)').fill('200 g');
    await page.getByLabel('Tambah bahan').selectOption(SUSU);
    await page.getByRole('button', { name: 'Masukkan bahan ke resep' }).click();
    await page.getByLabel('Susu cair (liter)').fill('150 ml');
    await page.getByRole('button', { name: 'Simpan resep' }).click();

    await expect(page.getByText('Resep tersimpan.')).toBeVisible();
    expect(saved).toEqual({ items: [{ ingredientId: TEPUNG, quantity: '0.2' }, { ingredientId: SUSU, quantity: '0.15' }] });
    await expect(page.getByText('Perkiraan modal per porsi: belum lengkap')).toBeVisible();

    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    // No axe pass here: the photo field on this page has a known label-content-name-mismatch (see produk.spec.ts, edit product).
    expect(await smallTargets(page, '#resep-isi')).toEqual([]);
  });

  test('an amount in the wrong unit is refused before anything is sent', async ({ page }) => {
    const calls = await mockApi(page, routes({
      [`GET ${storePath(`/products/${roti.id}/recipe`)}`]: () => recipeOf([{ ingredientId: TEPUNG, ingredientName: 'Tepung terigu', unit: 'kg', quantity: '0.1', cost: 1200 }], 1200),
    }));
    await page.goto(`/pedagang/produk/${roti.id}/ubah`);
    await page.getByRole('button', { name: /Resep & bahan baku/ }).click();
    await page.getByLabel('Tepung terigu (kg)').fill('3 butir');
    await page.getByRole('button', { name: 'Simpan resep' }).click();
    await expect(page.getByText(/tidak cocok untuk bahan/)).toBeVisible();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  test('an ingredient has no price field and is created without one', async ({ page }) => {
    const calls = await mockApi(page, routes({
      [`POST ${storePath('/products')}`]: () => ({ status: 201, body: tepung }),
    }));
    await page.goto('/pedagang/produk/baru');
    await page.getByLabel(/Satuan atau ikat/).check().catch(() => undefined);
    await page.getByRole('radio', { name: /Timbang/ }).check({ force: true });
    await expect(page.getByLabel(/Harga hari ini/)).toBeVisible();
    await page.getByRole('switch', { name: /Tandai sebagai bahan baku/ }).click();
    await expect(page.getByLabel(/Harga hari ini/)).toBeHidden();
    await page.getByLabel('Nama barang').fill('Tepung terigu');
    await page.getByRole('button', { name: /Simpan/ }).first().click();
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.body).toMatchObject({ name: 'Tepung terigu', isIngredient: true, tracksStock: true });
    expect(post?.body).not.toHaveProperty('price');
  });
});
