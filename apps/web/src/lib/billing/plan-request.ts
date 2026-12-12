/**
 * Plan requests on the screen: the words for each state, the addresses of the proof, and the proof file made ready to send.
 * A photo of a transfer is shrunk on the phone when it is big (a phone camera makes files of many MB); a PDF is sent as it is.
 * Nothing here decides anything: the server checks the bytes again and an admin decides the request.
 */
import { PROOF_MAX_BYTES, PROOF_TYPES, type apiSchema } from '@bakulanku/shared';
import type { z } from 'zod';

type Status = z.infer<typeof apiSchema.planRequest>['status'];

export const REQUEST_STATUS_LABELS: Record<Status, string> = {
  menunggu_bukti: 'Menunggu bukti transfer',
  menunggu_review: 'Sedang diperiksa admin',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dibatalkan: 'Dibatalkan',
};

export const isOpen = (status: Status) => status === 'menunggu_bukti' || status === 'menunggu_review';

/** The address of a proof for the signed-in store. It goes into a link or an `<img src>`, not through the api client. */
export const proofUrl = (storeId: string, requestId: string, proofId: string) =>
  `/api/v1/merchant/stores/${storeId}/billing/requests/${requestId}/proof/${proofId}`;
export const adminProofUrl = (requestId: string, proofId: string) => `/api/v1/admin/plan-requests/${requestId}/proof/${proofId}`;

const WORDS = {
  kind: 'Pilih foto (JPEG, PNG, WebP) atau berkas PDF.',
  big: 'Berkas terlalu besar. Maksimal 5 MB. Foto ulang dengan ukuran lebih kecil.',
  unreadable: 'Berkas tidak bisa dibaca. Coba berkas lain.',
} as const;

export class ProofError extends Error {}

/** Photos above this are redrawn smaller; under it they are sent as they are. */
const SHRINK_ABOVE = 3.5 * 1024 * 1024;
const MAX_SIDE = 2000;
const INPUT_LIMIT = 30 * 1024 * 1024;

const toBase64 = (bytes: Uint8Array) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

async function shrink(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new ProofError(WORDS.unreadable);
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new ProofError(WORDS.unreadable);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.75, 0.65, 0.5]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= PROOF_MAX_BYTES - 256 * 1024) return blob;
    }
    throw new ProofError(WORDS.big);
  } finally {
    bitmap.close();
  }
}

/** The request body for a file the person chose. Throws a `ProofError` whose message is ready to show. */
export async function proofBody(file: File): Promise<{ contentType: (typeof PROOF_TYPES)[number]; data: string }> {
  const type = PROOF_TYPES.find((t) => t === file.type);
  if (!type) throw new ProofError(WORDS.kind);
  if (file.size > INPUT_LIMIT) throw new ProofError(WORDS.big);
  let blob: Blob = file;
  let contentType: (typeof PROOF_TYPES)[number] = type;
  if (type !== 'application/pdf' && file.size > SHRINK_ABOVE) {
    blob = await shrink(file);
    contentType = 'image/jpeg';
  }
  if (blob.size > PROOF_MAX_BYTES) throw new ProofError(WORDS.big);
  return { contentType, data: toBase64(new Uint8Array(await blob.arrayBuffer())) };
}
