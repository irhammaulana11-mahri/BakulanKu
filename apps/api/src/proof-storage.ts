/**
 * Proof of a transfer on the data disk, in its own folder next to the product photos and never served from a public address.
 * The file name is built from two ids that came out of the database; every id is checked again before it touches a path, and a
 * file is written under another name first and moved into place. What a file is comes from its bytes, never from the request.
 */
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PROOF_TYPES } from '@bakulanku/shared';

export type ProofType = (typeof PROOF_TYPES)[number];
export interface ProofKey { storeId: string; id: string; type: ProofType }

export interface ProofStorage {
  save(key: ProofKey, bytes: Buffer): Promise<void>;
  load(key: ProofKey): Promise<Buffer | null>;
  remove(key: ProofKey): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EXTENSION: Record<ProofType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

/** What the bytes really are. Null when they are not a JPEG, PNG, WebP or PDF. */
export function sniffProofType(bytes: Buffer): ProofType | null {
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 5 && bytes.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

export function createDiskProofStorage(directory: string): ProofStorage {
  const where = ({ storeId, id, type }: ProofKey) => {
    if (!UUID.test(storeId) || !UUID.test(id) || !(type in EXTENSION)) throw new Error('Not a proof key');
    return { folder: join(directory, storeId), file: join(directory, storeId, `${id}.${EXTENSION[type]}`) };
  };
  return {
    async save(key, bytes) {
      const { folder, file } = where(key);
      await mkdir(folder, { recursive: true, mode: 0o750 });
      const part = `${file}.part`;
      try {
        await writeFile(part, bytes, { mode: 0o640 });
        await rename(part, file);
      } catch (error) {
        await rm(part, { force: true }).catch(() => undefined);
        throw error;
      }
    },
    async load(key) {
      try {
        return await readFile(where(key).file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },
    async remove(key) {
      try {
        await rm(where(key).file, { force: true });
      } catch {
        // A leftover file costs disk, not correctness.
      }
    },
  };
}
