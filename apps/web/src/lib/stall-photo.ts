/**
 * Client-side resizing and encoding for the merchant registration stall photo.
 * Scales the longest side to 1600 px and encodes as JPEG (~0.8 quality) so the upload stays well under 5 MB.
 */
import { PROOF_MAX_BYTES, type apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';

export type StallPhotoBody = z.output<typeof apiSchema.stallPhotoBody>;
export type StallPhotoErrorCode = 'foto_tidak_valid' | 'foto_terlalu_besar';

const MAX_SIDE = 1600;
const INPUT_LIMIT = 30 * 1024 * 1024;
const QUALITIES = [0.8, 0.65, 0.5] as const;

const MESSAGES: Record<StallPhotoErrorCode, string> = {
  foto_tidak_valid: 'Berkas ini bukan foto yang bisa dibaca. Pilih foto lain (JPEG, PNG, atau WebP).',
  foto_terlalu_besar: 'Ukuran foto terlalu besar (maksimal 5 MB). Coba foto ulang dengan ukuran lebih kecil.',
};

export class StallPhotoError extends Error {
  constructor(readonly code: StallPhotoErrorCode, message = MESSAGES[code]) {
    super(message);
  }
}

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(text);
}

/** Resizes and compresses a selected image file into a JPEG payload ready for `POST .../photo`. */
export async function prepareStallPhoto(file: File): Promise<{ body: StallPhotoBody; previewUrl: string }> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new StallPhotoError('foto_tidak_valid');
  }
  if (file.size > INPUT_LIMIT) {
    throw new StallPhotoError('foto_terlalu_besar');
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new StallPhotoError('foto_tidak_valid');
  }

  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new StallPhotoError('foto_tidak_valid');

    // Fill white so transparent PNG/WebP images convert cleanly to JPEG without hex literals.
    context.fillStyle = 'rgb(255, 255, 255)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of QUALITIES) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= PROOF_MAX_BYTES) {
        const data = toBase64(new Uint8Array(await blob.arrayBuffer()));
        return {
          body: { contentType: 'image/jpeg', data },
          previewUrl: URL.createObjectURL(blob),
        };
      }
    }
    throw new StallPhotoError('foto_terlalu_besar');
  } finally {
    bitmap.close();
  }
}
