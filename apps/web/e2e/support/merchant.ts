/** Mocked API for the merchant screens. Fixtures are parsed with the shared zod schemas, so they keep the contract's shape. */
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { apiSchema } from '@bakulanku/shared';
import { expect, type Page, type Request } from '@playwright/test';
import type { z } from 'zod';

export const SCREENSHOTS = path.join(import.meta.dirname, '..', '..', 'screenshots');
export const STORE_ID = '0b9f3f1e-8f4c-4c38-9a53-1f6f0c1c2a10';
const M = `/v1/merchant/stores/${STORE_ID}`;

export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

type Me = z.input<typeof apiSchema.meResponse>;
type MeStore = Me['stores'][number];
const OWNER: MeStore['permissions'] = [
  'pesanan.lihat', 'pesanan.proses', 'pesanan.konfirmasi_harga', 'pesanan.batalkan', 'kasir.transaksi',
  'produk.lihat', 'produk.ubah', 'stok.lihat', 'stok.opname', 'pengeluaran.catat', 'kas.lihat_laporan', 'kas.koreksi', 'toko.pengaturan', 'rekening.ubah', 'toko.blokir_nomor', 'langganan.kelola', 'wa.ubah', 'karyawan.kelola', 'kulakan.catat', 'kulakan.batalkan', 'bon.lihat', 'bon.kelola', 'tim.kelola', 'absensi.mandiri',
];

export function me(store: Partial<MeStore> = {}): Me {
  return apiSchema.meResponse.parse({
    user: { id: id(900), name: 'Bu Sri', phone: '6281234567890', isPlatformAdmin: false },
    stores: [{
      storeId: STORE_ID, slug: 'sayur-bu-sri', name: 'Lapak Bu Sri', role: 'pemilik', permissions: OWNER,
      plan: 'pedagang', trialEndsAt: null, ...store,
    }],
  });
}
export const staff = (permissions: MeStore['permissions']) => me({ role: 'karyawan', permissions });

export const CATEGORY = { sayur: id(1), sabun: id(2), rokok: id(3) };
export const categories = apiSchema.categoryList.parse({
  items: [
    { id: CATEGORY.sayur, name: 'Sayur & buah', sortOrder: 1, isTobacco: false },
    { id: CATEGORY.sabun, name: 'Sabun & perawatan diri', sortOrder: 9, isTobacco: false },
    { id: CATEGORY.rokok, name: 'Rokok', sortOrder: 11, isTobacco: true },
  ],
});

type Product = z.input<typeof apiSchema.product>;
let unitSeed = 500;
function product(n: number, fields: Partial<Product> & Pick<Product, 'name' | 'kind' | 'unit'>): Product {
  return {
    id: id(100 + n), categoryId: null, barcode: null, isActive: true, inStock: true, isTobacco: false,
    photoId: null, tracksStock: fields.kind === 'kemasan', isIngredient: false, serviceDurationHours: null, recipeCount: 0, stock: null, minStock: null, price: 10000,
    units: [{ id: id(unitSeed++), name: fields.unit, content: '1', isBase: true, wholesale: null, price: null, isActive: true }],
    ...fields,
  };
}

export const PRODUCT = { cabai: id(101), kangkung: id(102), sabun: id(103), kopi: id(104), tomat: id(105) };
export const products = apiSchema.productList.parse({
  items: [
    product(1, { name: 'Cabai rawit', kind: 'timbang', unit: 'kg', categoryId: CATEGORY.sayur, price: 60000 }),
    product(2, { name: 'Kangkung', kind: 'satuan', unit: 'ikat', categoryId: CATEGORY.sayur, price: 3000 }),
    product(3, {
      name: 'Sabun Lifebuoy', kind: 'kemasan', unit: 'pcs', categoryId: CATEGORY.sabun, price: 4500, stock: '3', minStock: '6',
      units: [
        { id: id(601), name: 'pcs', content: '1', isBase: true, wholesale: null, price: 4500, isActive: true },
        { id: id(602), name: 'lusin', content: '12', isBase: false, wholesale: null, price: 51000, isActive: true },
      ],
    }),
    product(4, { name: 'Kopi sachet', kind: 'kemasan', unit: 'sachet', price: 1500, stock: '40', minStock: '10' }),
    product(5, { name: 'Tomat', kind: 'timbang', unit: 'kg', categoryId: CATEGORY.sayur, price: 14000, isActive: false }),
  ],
  nextCursor: null,
});

export const dailyPrices = apiSchema.dailyPriceList.parse({
  date: '2026-12-07',
  items: [
    { productId: id(201), name: 'Bawang merah', unit: 'kg', price: 36000, previousPrice: 36000, checkedToday: false },
    { productId: id(202), name: 'Cabai rawit', unit: 'kg', price: 60000, previousPrice: 58000, checkedToday: true },
    { productId: id(203), name: 'Tomat', unit: 'kg', price: 14000, previousPrice: 14000, checkedToday: false },
    { productId: id(204), name: 'Kangkung', unit: 'ikat', price: 3000, previousPrice: 3000, checkedToday: false },
    { productId: id(205), name: 'Wortel', unit: 'kg', price: 12000, previousPrice: 12000, checkedToday: false },
  ],
});

export interface Reply {
  status?: number;
  body?: unknown;
}
type Handler = (request: Request) => Reply | unknown | Promise<Reply | unknown>;
export type Routes = Record<string, Handler>;

export const fail = (status: number, code: string, message: string): Reply => ({ status, body: { error: { code, message } } });

/** Default answers for an owner on the Pedagang plan. Keys are "METHOD /v1/path" with the store already filled in. */
export function merchantRoutes(overrides: Routes = {}): Routes {
  return {
    'GET /v1/me': () => me(),
    [`GET ${M}/categories`]: () => categories,
    [`GET ${M}/products`]: () => products,
    [`GET ${M}/daily-prices`]: () => dailyPrices,
    // Wrapped in `body`: the answer has a `status` field, which the mock would take for an HTTP status.
    [`GET ${M}/wa-settings`]: () => ({ body: { configured: false, provider: null, sessionId: null, baseUrl: null, timeoutMs: null, status: null, testedAt: null } }),
    [`GET ${M}/staff`]: () => ({ items: [], limit: 1 }),
    [`GET ${M}/qris`]: () => ({ configured: false, merchantName: null, payload: null, updatedAt: null }),
    [`GET ${M}/billing`]: () => ({ plan: 'pedagang', cycle: 'bulanan', periodEndsAt: null, invoices: [], payTo: null }),
    ...overrides,
  };
}

export const storePath = (suffix: string) => `${M}${suffix}`;

/** Routes every /api call to `routes`; unknown routes answer 501. Returns the requests that were made. */
export async function mockApi(page: Page, routes: Routes) {
  const calls: { method: string; path: string; body: unknown; headers: Record<string, string> }[] = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const key = `${request.method()} ${url.pathname.replace(/^\/api/, '')}`;
    calls.push({ method: request.method(), path: key, body: request.postDataJSON() as unknown, headers: request.headers() });
    const handler = routes[key];
    const result = await (handler ? handler(request) : fail(501, 'belum_tersedia', 'Belum tersedia'));
    const reply: Reply = result && typeof result === 'object' && ('status' in result || 'body' in result) ? result as Reply : { body: result };
    await route.fulfill({ status: reply.status ?? 200, contentType: 'application/json', body: JSON.stringify(reply.body ?? null) });
  });
  return calls;
}

export async function checkA11y(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

const INTERACTIVE = 'button, a[href], input, select, textarea, [role="spinbutton"], [tabindex]:not([tabindex="-1"])';

/** Visible interactive elements under 48×48px. */
export async function smallTargets(page: Page, scope = 'main') {
  const sizes = await page.locator(scope).locator(INTERACTIVE).evaluateAll((elements) => elements
    .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
    .map((el) => {
      const box = el.getBoundingClientRect();
      const name = el.getAttribute('aria-label') ?? el.textContent?.trim() ?? el.tagName;
      return { name: `${el.tagName.toLowerCase()} "${name}"`, width: Math.round(box.width), height: Math.round(box.height) };
    }));
  expect(sizes.length).toBeGreaterThan(0);
  return sizes.filter(({ width, height }) => width < 48 || height < 48);
}

export async function scrollWidth(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth);
}
