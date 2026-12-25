import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { PRODUCT, SCREENSHOTS, checkA11y, fail, merchantRoutes, mockApi, products, scrollWidth, smallTargets, storePath } from './support/merchant';

/** A real picture the browser can decode: a PNG of the given size, with a gradient so it does not shrink to nothing. */
function png(width: number, height: number): Buffer {
  const crc = (buffer: Buffer) => {
    let c = ~0;
    for (const byte of buffer) {
      c ^= byte;
      for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * (width * 3 + 1) + 1 + x * 3;
      rows[at] = (x * 255) / width; rows[at + 1] = (y * 255) / height; rows[at + 2] = ((x + y) * 7) % 256;
    }
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** The size of a JPEG, read from its start-of-frame marker. */
function jpegSize(bytes: Buffer): { width: number; height: number } {
  for (let i = 2; i < bytes.length - 9;) {
    if (bytes[i] !== 0xff) { i += 1; continue; }
    const marker = bytes[i + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
    i += 2 + bytes.readUInt16BE(i + 2);
  }
  throw new Error('no frame in the JPEG');
}

const PHOTO_ID = '00000000-0000-4000-8000-0000000000f1';
const CREATED_ID = '00000000-0000-4000-8000-000000000999';
const created = (body: { name: string; price: number; unit: string; kind: string }) => ({
  status: 201,
  body: {
    id: CREATED_ID, name: body.name, categoryId: null, kind: body.kind, unit: body.unit, barcode: null, isActive: true, inStock: true, isTobacco: false,
    photoId: null, tracksStock: body.kind === 'kemasan', isIngredient: false, serviceDurationHours: null, recipeCount: 0, stock: '0', minStock: null, price: body.price,
    units: [{ id: '00000000-0000-4000-8000-000000000998', name: body.unit, content: '1', isBase: true, wholesale: null, price: body.price, isActive: true }],
  },
});
/** The picture itself is served as an image (the mock otherwise answers every /api call with JSON). */
const serveImages = (page: Page) => page.route('**/api/v1/**/photo/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: png(8, 8) }));
const fillBasics = async (page: Page) => {
  await page.getByRole('radio', { name: /Kemasan/ }).check();
  await page.getByLabel('Nama barang').fill('Sabun Nuvo');
  await page.getByLabel('Harga jual per pcs').fill('4000');
};

test.describe('the photo of a product', () => {
  test('is optional: a product without one is saved with no photo request', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes({ [`POST ${storePath('/products')}`]: (r) => created(r.postDataJSON() as never) }));
    await page.goto('/pedagang/produk/baru');
    await fillBasics(page);
    await expect(page.getByText('(boleh dikosongkan)')).toBeVisible();
    await page.getByRole('button', { name: 'Simpan barang' }).click();
    await expect(page).toHaveURL(/\/pedagang\/produk$/);
    expect(calls.filter((c) => c.path.includes('/photo'))).toEqual([]);
  });

  test('can be taken straight from the camera, or picked from the gallery', async ({ page }) => {
    await mockApi(page, merchantRoutes({}));
    await page.goto('/pedagang/produk/baru');
    await fillBasics(page);
    const region = page.getByRole('region', { name: /Foto barang/ });
    const camera = region.locator('input[type="file"][capture="environment"]');

    const chooser = page.waitForEvent('filechooser');
    await region.getByRole('button', { name: 'Ambil foto' }).click();
    expect(await (await chooser).element().getAttribute('capture')).toBe('environment');
    await expect(region.getByRole('button', { name: 'Dari galeri' })).toBeVisible();

    await camera.setInputFiles({ name: 'jepret.png', mimeType: 'image/png', buffer: png(64, 64) });
    await expect(page.getByRole('img', { name: 'Foto barang' })).toBeVisible();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page)).toEqual([]);
  });

  test('is shrunk on the phone before it is sent, as a JPEG under the server\'s limit, and the product is saved first', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes({
      [`POST ${storePath('/products')}`]: (r) => created(r.postDataJSON() as never),
      [`PUT ${storePath(`/products/${CREATED_ID}/photo`)}`]: () => ({ photoId: PHOTO_ID }),
    }));
    await page.goto('/pedagang/produk/baru');
    await fillBasics(page);
    await page.getByRole('region', { name: /Foto barang/ }).locator('input[type="file"]:not([capture])').setInputFiles({ name: 'kamera.png', mimeType: 'image/png', buffer: png(2400, 1600) });
    await expect(page.getByRole('img', { name: 'Foto barang' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ganti foto barang' })).toBeVisible();

    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
    await page.screenshot({ path: `${SCREENSHOTS}/produk-foto-360.png`, fullPage: true });

    await page.getByRole('button', { name: 'Simpan barang' }).click();
    await expect(page).toHaveURL(/\/pedagang\/produk(\?notice=.*)?$/);
    const sent = calls.filter((c) => c.method === 'POST' || c.method === 'PUT').map((c) => c.method);
    expect(sent).toEqual(['POST', 'PUT']);
    const body = calls.find((c) => c.method === 'PUT')!.body as { contentType: string; data: string };
    expect(body.contentType).toBe('image/jpeg');
    const bytes = Buffer.from(body.data, 'base64');
    expect(bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))).toBe(true);
    expect(bytes.length).toBeLessThanOrEqual(400 * 1024);
    expect(jpegSize(bytes)).toEqual({ width: 800, height: 533 });
  });

  test('can be taken back before saving, and a file that is not a picture is refused in words', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes({ [`POST ${storePath('/products')}`]: (r) => created(r.postDataJSON() as never) }));
    await page.goto('/pedagang/produk/baru');
    await fillBasics(page);
    await page.getByRole('region', { name: /Foto barang/ }).locator('input[type="file"]:not([capture])').setInputFiles({ name: 'catatan.txt', mimeType: 'text/plain', buffer: Buffer.from('bukan foto') });
    await expect(page.getByText('File ini bukan foto. Pilih foto dari kamera atau galeri.')).toBeVisible();
    await page.getByRole('region', { name: /Foto barang/ }).locator('input[type="file"]:not([capture])').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png(64, 64) });
    await expect(page.getByRole('img', { name: 'Foto barang' })).toBeVisible();
    await page.getByRole('button', { name: 'Hapus foto' }).click();
    await expect(page.getByRole('img', { name: 'Foto barang' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Simpan barang' }).click();
    await expect(page).toHaveURL(/\/pedagang\/produk(\?notice=.*)?$/);
    expect(calls.filter((c) => c.path.includes('/photo'))).toEqual([]);
  });

  test('that fails to upload does not lose the product, and does not save it twice', async ({ page }) => {
    const calls = await mockApi(page, merchantRoutes({
      [`POST ${storePath('/products')}`]: (r) => created(r.postDataJSON() as never),
      [`PUT ${storePath(`/products/${CREATED_ID}/photo`)}`]: () => fail(400, 'foto_tidak_valid', 'Foto harus berupa JPEG atau WebP yang utuh.'),
    }));
    await page.goto('/pedagang/produk/baru');
    await fillBasics(page);
    await page.getByRole('region', { name: /Foto barang/ }).locator('input[type="file"]:not([capture])').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png(300, 200) });
    await page.getByRole('button', { name: 'Simpan barang' }).click();
    await expect(page.getByText('Sabun Nuvo sudah tersimpan, tetapi fotonya belum terunggah')).toBeVisible();
    await expect(page.getByText('Foto harus berupa JPEG atau WebP yang utuh.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Pasang foto lagi' })).toHaveAttribute('href', `/pedagang/produk/${CREATED_ID}/ubah`);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(await smallTargets(page)).toEqual([]);
    await checkA11y(page);
  });

  test('shows in the list, on the detail and in the editor, and can be removed', async ({ page }) => {
    const withPhoto = { ...products, items: products.items.map((p) => (p.id === PRODUCT.sabun ? { ...p, photoId: PHOTO_ID } : p)) };
    const calls = await mockApi(page, merchantRoutes({
      [`GET ${storePath('/products')}`]: () => withPhoto,
      [`PATCH ${storePath(`/products/${PRODUCT.sabun}`)}`]: () => withPhoto.items[2],
      [`DELETE ${storePath(`/products/${PRODUCT.sabun}/photo`)}`]: () => ({ status: 204, body: null }),
    }));
    await serveImages(page);
    await page.goto('/pedagang/produk');
    const thumb = page.getByRole('img', { name: 'Sabun Lifebuoy' });
    await expect(thumb).toHaveAttribute('src', new RegExp(`/api/v1/merchant/stores/.+/products/${PRODUCT.sabun}/photo/${PHOTO_ID}$`));
    await expect(page.getByRole('img')).toHaveCount(1);
    expect(await scrollWidth(page)).toBeLessThanOrEqual(360);
    await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({ path: `${SCREENSHOTS}/produk-daftar-foto-360.png`, fullPage: true });

    await page.goto(`/pedagang/produk/${PRODUCT.sabun}`);
    await expect(page.getByRole('img', { name: 'Sabun Lifebuoy' })).toBeVisible();
    await page.getByRole('link', { name: 'Ubah barang' }).click();
    await expect(page.getByRole('img', { name: 'Foto barang' })).toBeVisible();
    await page.getByRole('button', { name: 'Hapus foto' }).click();
    await expect(page.getByRole('img', { name: 'Foto barang' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Simpan barang' }).click();
    await page.getByRole('button', { name: 'Ya, simpan' }).click();
    await expect(page).toHaveURL(/\/pedagang\/produk(\?notice=.*)?$/);
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(0);
  });

  test('that fails to change on the edit page can be tried again from that page', async ({ page }) => {
    const withPhoto = { ...products, items: products.items.map((p) => (p.id === PRODUCT.sabun ? { ...p, photoId: PHOTO_ID } : p)) };
    await mockApi(page, merchantRoutes({
      [`GET ${storePath('/products')}`]: () => withPhoto,
      [`DELETE ${storePath(`/products/${PRODUCT.sabun}/photo`)}`]: () => fail(503, 'foto_belum_aktif', 'Foto belum bisa disimpan di server ini. Hubungi pengelola server.'),
    }));
    await serveImages(page);
    await page.goto(`/pedagang/produk/${PRODUCT.sabun}/ubah`);
    await page.getByRole('button', { name: 'Hapus foto' }).click();
    await page.getByRole('button', { name: 'Simpan barang' }).click();
    await page.getByRole('button', { name: 'Ya, simpan' }).click();
    await expect(page.getByText('Sabun Lifebuoy sudah tersimpan, tetapi fotonya belum terunggah')).toBeVisible();
    await page.getByRole('button', { name: 'Coba lagi' }).click();
    await expect(page.getByRole('button', { name: 'Simpan barang' })).toBeVisible();
    await expect(page.getByLabel('Nama barang')).toHaveValue('Sabun Lifebuoy');
  });
});
