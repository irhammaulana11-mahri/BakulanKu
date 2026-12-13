import { randomBytes } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDiskProofStorage } from '../src/proof-storage';

/** A small file that really starts like a JPEG, which is all the server looks at. */
export const jpegBytes = (size = 2000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(size)]);
export const photoBody = (bytes: Buffer = jpegBytes(), contentType = 'image/jpeg') => ({ contentType, data: bytes.toString('base64') });
/** Private disk storage for the photos of stalls in a test. */
export async function tempStorage() {
  const dir = await mkdtemp(join(tmpdir(), 'bk-lapak-'));
  return { dir, storage: createDiskProofStorage(dir) };
}
