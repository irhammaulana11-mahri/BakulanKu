/**
 * Product photos on the data disk (`PHOTO_DIR`, in production /srv/data/bakulanku/foto). The name of a file is built here from two
 * ids that came out of the database, never from anything the client sent, and every id is checked once more before it touches a
 * path. A file is written under another name first and moved into place, so a half-written file is never served.
 */
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export type PhotoType = 'image/jpeg' | 'image/webp';
export interface PhotoKey { storeId: string; id: string; type: PhotoType }

export interface PhotoStorage {
  save(key: PhotoKey, bytes: Buffer): Promise<void>;
  /** Null when the file is not there. */
  load(key: PhotoKey): Promise<Buffer | null>;
  /** Never fails: a file that is already gone is what was wanted. */
  remove(key: PhotoKey): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EXTENSION: Record<PhotoType, string> = { 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/** What the bytes really are, whatever the request said. Null when they are neither a JPEG nor a WebP. */
export function sniffPhotoType(bytes: Buffer): PhotoType | null {
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export function createDiskPhotoStorage(directory: string): PhotoStorage {
  const where = ({ storeId, id, type }: PhotoKey) => {
    if (!UUID.test(storeId) || !UUID.test(id) || !(type in EXTENSION)) throw new Error('Not a photo key');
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
        // A full disk or a failed move must not leave a half file behind.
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
        // A leftover file costs disk, not correctness; nothing here may fail a request.
      }
    },
  };
}
