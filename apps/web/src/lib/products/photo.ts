/**
 * The optional photo of a product. The picture is shrunk on the phone before it leaves it: the longest side at most 800 px, as a WebP
 * (a JPEG where the browser cannot make one) aiming at 150 KB, and never over 380 KB (the server takes 400 KB). Drawing it again also
 * drops the camera's extra data (where the photo was taken), and a picture that is not a picture fails here with words, not on the
 * server with a code.
 */
import { PRODUCT_PHOTO_MAX_BYTES } from '@bakulanku/shared';

export const PHOTO_MAX_SIDE = 800;
/** The size we aim for: a product photo this small still looks sharp at 800 px and costs little data and disk. */
export const PHOTO_TARGET_BYTES = 150 * 1024;
/** A little under the server's limit, so base64 and rounding never push it over. A photo between the two is kept only if nothing smaller was possible. */
export const PHOTO_LIMIT_BYTES = PRODUCT_PHOTO_MAX_BYTES - 20 * 1024;
/** Best quality first: the first one that fits the target is the best-looking file that is small enough. */
const QUALITIES = [0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45];
const TYPES = ['image/webp', 'image/jpeg'] as const;
/** A phone camera makes 12 to 50 megapixels; more than this is a file that is not a photo, or a trap for the browser's memory. */
export const PHOTO_MAX_INPUT_BYTES = 30 * 1024 * 1024;

/** The size to draw at: the longest side at most `max`, never enlarged, in whole pixels. */
export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The address of a product's photo for the signed-in store. A new photo has a new id, so the address changes. */
export const photoUrl = (storeId: string, productId: string, photoId: string) =>
  `/api/v1/merchant/stores/${storeId}/products/${productId}/photo/${photoId}`;

/** The address of a photo in the public catalogue. */
export const publicPhotoUrl = (slug: string, productId: string, photoId: string) =>
  `/api/v1/stores/${slug}/products/${productId}/photo/${photoId}`;

const WORDS = {
  notPicture: 'File ini bukan foto. Pilih foto dari kamera atau galeri.',
  tooBig: 'File terlalu besar. Pilih foto lain.',
  unreadable: 'Foto tidak bisa dibaca. Coba foto lain.',
  stillBig: 'Foto masih terlalu besar setelah dikecilkan. Coba foto lain.',
} as const;

export class PhotoError extends Error {}

/** Makes a file of the given type and quality. A browser that cannot make the type answers with another one (usually PNG). */
export type Encoder = (type: string, quality: number) => Promise<Blob | null>;

/**
 * The smallest sensible file: WebP first, JPEG where WebP is not supported. For each type the quality goes down only until the
 * file is under the target. If the target is out of reach, the smallest file under the server's limit is taken.
 */
export async function encodeSmall(encode: Encoder): Promise<Blob> {
  let smallest: Blob | null = null;
  for (const type of TYPES) {
    for (const quality of QUALITIES) {
      const blob = await encode(type, quality);
      if (!blob) throw new PhotoError(WORDS.unreadable);
      if (blob.type !== type) break; // this browser cannot make this type: try the next one
      if (blob.size <= PHOTO_TARGET_BYTES) return blob;
      if (!smallest || blob.size < smallest.size) smallest = blob;
    }
    if (smallest) break; // the type worked but never reached the target: do not trade WebP for a bigger JPEG
  }
  if (!smallest || smallest.size > PHOTO_LIMIT_BYTES) throw new PhotoError(WORDS.stillBig);
  return smallest;
}

/** Shrinks a picture the person chose. Throws a `PhotoError` whose message is ready to show. */
export async function shrinkPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new PhotoError(WORDS.notPicture);
  if (file.size > PHOTO_MAX_INPUT_BYTES) throw new PhotoError(WORDS.tooBig);
  let bitmap: ImageBitmap;
  try {
    // "from-image": a photo taken with the phone held sideways is drawn upright.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoError(WORDS.unreadable);
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new PhotoError(WORDS.unreadable);
    // JPEG has no transparency: a transparent PNG would turn black without this.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    return await encodeSmall((type, quality) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality)));
  } finally {
    bitmap.close();
  }
}

/** The body for `putProductPhoto`. */
export async function photoBody(blob: Blob): Promise<{ contentType: 'image/jpeg' | 'image/webp'; data: string }> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { contentType: blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg', data: btoa(binary) };
}
