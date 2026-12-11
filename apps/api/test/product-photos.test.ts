/** The optional photo of a product: checked by its bytes, kept on disk, public only where the catalogue shows the product. */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDiskPhotoStorage, sniffPhotoType } from '../src/photo-storage';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

let h: Harness;
let bare: Harness;
let A: Awaited<ReturnType<Harness['store']>>;
let B: typeof A;
let dir: string;

const jpeg = (size = 2000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(size)]);
const webp = (size = 2000) => Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP'), randomBytes(size)]);
const body = (bytes: Buffer, contentType = 'image/jpeg') => ({ contentType, data: bytes.toString('base64') });
const M = (store: { storeId: string }) => `/v1/merchant/stores/${store.storeId}`;
const put = (productId: string, payload: object, store = A) => h.request('PUT', `${M(store)}/products/${productId}/photo`, store.cookie, payload);
const del = (productId: string, store = A) => h.request('DELETE', `${M(store)}/products/${productId}/photo`, store.cookie);
const list = async (store = A) => (await h.request('GET', `${M(store)}/products?limit=100`, store.cookie)).json().items as { id: string; photoId: string | null }[];
const photoOf = async (productId: string, store = A) => (await list(store)).find((p) => p.id === productId)!.photoId;
const own = (productId: string, photoId: string, store = A) => h.request('GET', `${M(store)}/products/${productId}/photo/${photoId}`, store.cookie);
const slugOf = async (store = A) => (await h.t.owner.db.select().from(h.s.stores).where(eq(h.s.stores.id, store.storeId)))[0]!.slug;
const open = async (productId: string, photoId: string, store = A) => h.app.inject({ method: 'GET', url: `/v1/stores/${await slugOf(store)}/products/${productId}/photo/${photoId}` });
const files = async () => (await readdir(dir, { recursive: true })).filter((f) => /\.(jpg|webp)$/.test(f));

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'bk-foto-'));
  h = await createHarness({ photos: createDiskPhotoStorage(dir), routes: contract.map(({ rateLimit: _limit, ...route }) => route) });
  bare = await createHarness();
  A = await h.store('foto-a');
  B = await h.store('foto-b');
});
afterAll(async () => { await h?.close(); await bare?.close(); await rm(dir, { recursive: true, force: true }); });

describe('sniffing the bytes', () => {
  it('knows a JPEG and a WebP by their first bytes, and nothing else', () => {
    expect(sniffPhotoType(jpeg())).toBe('image/jpeg');
    expect(sniffPhotoType(webp())).toBe('image/webp');
    expect(sniffPhotoType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBeNull();
    expect(sniffPhotoType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffPhotoType(Buffer.from('RIFF....WAVE....'))).toBeNull();
    expect(sniffPhotoType(Buffer.alloc(0))).toBeNull();
  });
});

describe('adding, showing and replacing', () => {
  it('keeps a photo on disk, tells the list about it, and serves the same bytes to the store and to the public', async () => {
    expect(await photoOf(A.productId)).toBeNull();
    const bytes = jpeg();
    const res = await put(A.productId, body(bytes));
    expect(res.statusCode).toBe(200);
    const { photoId } = res.json();
    expect(await photoOf(A.productId)).toBe(photoId);
    expect(await files()).toHaveLength(1);

    const mine = await own(A.productId, photoId);
    expect(mine.statusCode).toBe(200);
    expect(mine.headers['content-type']).toBe('image/jpeg');
    expect(mine.headers['x-content-type-options']).toBe('nosniff');
    expect(String(mine.headers['cache-control'])).toContain('private');
    expect(mine.rawPayload.equals(bytes)).toBe(true);

    const catalogue = (await h.app.inject({ method: 'GET', url: `/v1/stores/${await slugOf()}/products` })).json();
    expect(catalogue.items.find((i: { id: string }) => i.id === A.productId).photoId).toBe(photoId);
    const pub = await open(A.productId, photoId);
    expect(pub.statusCode).toBe(200);
    expect(pub.rawPayload.equals(bytes)).toBe(true);
    expect(String(pub.headers['cache-control'])).toContain('public');
  });

  it('gives a replacement a new address, removes the old file, and a WebP is fine too', async () => {
    const before = (await photoOf(A.productId))!;
    const bytes = webp();
    const res = await put(A.productId, body(bytes, 'image/webp'));
    expect(res.statusCode).toBe(200);
    const after = res.json().photoId;
    expect(after).not.toBe(before);
    expect((await own(A.productId, before)).statusCode).toBe(404);
    expect((await open(A.productId, before)).statusCode).toBe(404);
    expect((await open(A.productId, after)).headers['content-type']).toBe('image/webp');
    expect(await files()).toHaveLength(1);
    expect(await h.t.owner.db.select().from(h.s.productPhotos).where(eq(h.s.productPhotos.productId, A.productId))).toHaveLength(1);
  });

  it('is removed on request, from the disk and from the list, and removing it twice is fine', async () => {
    const id = (await photoOf(A.productId))!;
    expect((await del(A.productId)).statusCode).toBe(204);
    expect(await photoOf(A.productId)).toBeNull();
    expect(await files()).toHaveLength(0);
    expect((await open(A.productId, id)).statusCode).toBe(404);
    expect((await del(A.productId)).statusCode).toBe(204);
  });

  it('is written to the audit log with the size and nothing of the picture', async () => {
    await put(A.productId, body(jpeg(500)));
    await del(A.productId);
    const rows = await h.t.owner.db.select().from(h.s.auditLogs).where(and(eq(h.s.auditLogs.storeId, A.storeId), eq(h.s.auditLogs.objectType, 'produk')));
    expect([...new Set(rows.map((r) => r.action))].sort()).toEqual(['produk.foto_dihapus', 'produk.foto_dipasang']);
    for (const row of rows) expect(JSON.stringify(row.detail)).not.toMatch(/data|base64/);
  });
});

describe('what is refused', () => {
  it.each([
    ['a PNG that says it is a JPEG', () => body(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(500)]))],
    ['a JPEG that says it is a WebP', () => body(jpeg(), 'image/webp')],
    ['an SVG that says it is a JPEG', () => body(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${'a'.repeat(300)}</svg>`))],
    ['text that is not base64', () => ({ contentType: 'image/jpeg', data: 'bukan foto '.repeat(20) })],
    ['a type that is not allowed', () => body(jpeg(), 'image/svg+xml')],
    ['a photo over 400 KB', () => body(jpeg(420 * 1024))],
    ['a field the request does not have', () => ({ ...body(jpeg()), name: '../../etc/passwd' })],
  ])('%s', async (_name, payload) => {
    const res = await put(A.productId, payload());
    expect(res.statusCode).toBe(400);
    expect(await files()).toHaveLength(0);
    expect(await photoOf(A.productId)).toBeNull();
  });

  it('answers 400 for an id that is not an id, so nothing can name a path', async () => {
    expect((await h.request('GET', `${M(A)}/products/${A.productId}/photo/..%2F..%2Fetc`, A.cookie)).statusCode).toBe(400);
    expect((await h.app.inject({ method: 'GET', url: `/v1/stores/${await slugOf()}/products/${A.productId}/photo/x.jpg` })).statusCode).toBe(400);
  });

  it('is refused to staff without the right to change products, and to another store', async () => {
    const reader = await h.member(A.storeId, 'karyawan', { 'produk.lihat': true });
    expect((await h.request('PUT', `${M(A)}/products/${A.productId}/photo`, reader.cookie, body(jpeg()))).statusCode).toBe(403);
    expect((await h.request('DELETE', `${M(A)}/products/${A.productId}/photo`, reader.cookie)).statusCode).toBe(403);
    const writer = await h.member(A.storeId, 'karyawan', { 'produk.ubah': true });
    expect((await h.request('PUT', `${M(A)}/products/${A.productId}/photo`, writer.cookie, body(jpeg()))).statusCode).toBe(200);
    await del(A.productId);
    // Store B's owner on store A's address, and on store A's product under B's own address.
    expect((await put(A.productId, body(jpeg()), { ...B, storeId: A.storeId } as never)).statusCode).toBeGreaterThanOrEqual(403);
    expect((await put(A.productId, body(jpeg()), B)).statusCode).toBe(404);
    expect(await files()).toHaveLength(0);
  });

  it('answers 503 on a server with nowhere to keep photos', async () => {
    const other = await bare.store('foto-c');
    expect((await bare.request('PUT', `${M(other)}/products/${other.productId}/photo`, other.cookie, body(jpeg()))).statusCode).toBe(503);
  });
});

describe('who may see it', () => {
  it('keeps the photo of a switched-off product out of the public catalogue, and of tobacco', async () => {
    const id = (await put(A.productId, body(jpeg()))).json().photoId as string;
    expect((await open(A.productId, id)).statusCode).toBe(200);
    await h.request('PATCH', `${M(A)}/products/${A.productId}`, A.cookie, { isActive: false });
    expect((await open(A.productId, id)).statusCode).toBe(404);
    expect((await own(A.productId, id)).statusCode).toBe(200);
    await h.request('PATCH', `${M(A)}/products/${A.productId}`, A.cookie, { isActive: true });
    expect((await open(A.productId, id)).statusCode).toBe(200);

    const [tobacco] = (await h.t.owner.db.select().from(h.s.categories).where(and(eq(h.s.categories.storeId, A.storeId), eq(h.s.categories.tobacco, true))));
    const kretek = (await h.request('POST', `${M(A)}/products`, A.cookie, { name: 'Kretek', kind: 'kemasan', unit: 'bungkus', price: 30000, categoryId: tobacco!.id })).json();
    const tid = (await put(kretek.id, body(jpeg()))).json().photoId as string;
    expect((await own(kretek.id, tid)).statusCode).toBe(200);
    expect((await open(kretek.id, tid)).statusCode).toBe(404);
    expect(((await h.app.inject({ method: 'GET', url: `/v1/stores/${await slugOf()}/products` })).json().items as { id: string }[]).some((i) => i.id === kretek.id)).toBe(false);
  });

  it('does not hand a store\'s photo to another store, nor to a wrong slug or product', async () => {
    const id = (await photoOf(A.productId))!;
    expect((await own(A.productId, id, B)).statusCode).toBeGreaterThanOrEqual(403);
    expect((await h.app.inject({ method: 'GET', url: `/v1/stores/${await slugOf(B)}/products/${A.productId}/photo/${id}` })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'GET', url: `/v1/stores/${await slugOf()}/products/${B.productId}/photo/${id}` })).statusCode).toBe(404);
    expect(existsSync(dir)).toBe(true);
  });
});
