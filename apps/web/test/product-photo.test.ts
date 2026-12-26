import { apiSchema } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import { encodeSmall, fitWithin, photoBody, photoUrl, publicPhotoUrl, PHOTO_LIMIT_BYTES, PHOTO_MAX_SIDE, PHOTO_TARGET_BYTES, type Encoder } from '@/lib/products/photo';

describe('fitWithin', () => {
  it('shrinks the longest side to the limit and keeps the shape', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 600, height: 800 });
    expect(fitWithin(4000, 4000)).toEqual({ width: 800, height: 800 });
  });

  it('never enlarges a small picture, and never gives a side of zero', () => {
    expect(fitWithin(400, 300)).toEqual({ width: 400, height: 300 });
    expect(fitWithin(10_000, 3)).toEqual({ width: PHOTO_MAX_SIDE, height: 1 });
  });
});

describe('the address of a photo', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  it('goes through the web app\'s /api, for the store and for the public catalogue', () => {
    expect(photoUrl(id, id, id)).toBe(`/api/v1/merchant/stores/${id}/products/${id}/photo/${id}`);
    expect(publicPhotoUrl('toko-sri', id, id)).toBe(`/api/v1/stores/toko-sri/products/${id}/photo/${id}`);
  });
});

describe('the body that is sent', () => {
  it('is base64 of the bytes, a JPEG, and what the server\'s contract accepts', async () => {
    const bytes = new Uint8Array(50_000).map((_, i) => (i % 251));
    bytes.set([0xff, 0xd8, 0xff, 0xe0]);
    const body = await photoBody(new Blob([bytes], { type: 'image/jpeg' }));
    expect(apiSchema.productPhotoBody.safeParse(body).success).toBe(true);
    expect(Buffer.from(body.data, 'base64').equals(Buffer.from(bytes))).toBe(true);
  });

  it('keeps the target under what the server takes', () => {
    expect(PHOTO_TARGET_BYTES).toBeLessThan(400 * 1024);
  });
});

/** A fake encoder: the size of the file follows the quality, as a real one does. */
const fakeEncoder = (types: string[], bytesAt: (quality: number) => number): Encoder => async (type, quality) =>
  new Blob([new Uint8Array(bytesAt(quality))], { type: types.includes(type) ? type : 'image/png' });

describe('encodeSmall', () => {
  it('takes WebP at the best quality that is small enough, and does not go lower than needed', async () => {
    const blob = await encodeSmall(fakeEncoder(['image/webp', 'image/jpeg'], (q) => Math.round(q * 200_000)));
    expect(blob.type).toBe('image/webp');
    expect(blob.size).toBeLessThanOrEqual(PHOTO_TARGET_BYTES);
    expect(blob.size).toBeGreaterThan(PHOTO_TARGET_BYTES * 0.8);
  });

  it('keeps the first quality when the picture is already small', async () => {
    const blob = await encodeSmall(fakeEncoder(['image/webp'], () => 20_000));
    expect(blob.size).toBe(20_000);
  });

  it('falls back to JPEG when the browser cannot make WebP', async () => {
    const blob = await encodeSmall(fakeEncoder(['image/jpeg'], (q) => Math.round(q * 100_000)));
    expect(blob.type).toBe('image/jpeg');
  });

  it('accepts the smallest file under the server limit when the preferred size cannot be reached', async () => {
    const blob = await encodeSmall(fakeEncoder(['image/webp', 'image/jpeg'], (q) => Math.round(q * 700_000)));
    expect(blob.size).toBeLessThanOrEqual(PHOTO_LIMIT_BYTES);
  });

  it('refuses a picture that stays over the server limit at every quality', async () => {
    await expect(encodeSmall(fakeEncoder(['image/webp', 'image/jpeg'], () => PHOTO_LIMIT_BYTES + 1))).rejects.toThrow('terlalu besar');
  });

  it('refuses when the browser gives no file at all', async () => {
    await expect(encodeSmall(async () => null)).rejects.toThrow('tidak bisa dibaca');
  });
});

describe('the body for a WebP', () => {
  it('declares WebP and is accepted by the contract', async () => {
    const bytes = new Uint8Array(50_000).map((_, i) => (i % 251));
    bytes.set([0x52, 0x49, 0x46, 0x46], 0);
    const body = await photoBody(new Blob([bytes], { type: 'image/webp' }));
    expect(body.contentType).toBe('image/webp');
    expect(apiSchema.productPhotoBody.safeParse(body).success).toBe(true);
  });
});
