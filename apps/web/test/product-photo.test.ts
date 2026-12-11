import { apiSchema } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
import { fitWithin, photoBody, photoUrl, publicPhotoUrl, PHOTO_MAX_SIDE, PHOTO_TARGET_BYTES } from '@/lib/products/photo';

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
