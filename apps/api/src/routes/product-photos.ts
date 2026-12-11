/**
 * The photo of a product (optional). The app shrinks the picture on the phone; here the bytes are checked again (a JPEG or a WebP
 * of at most 400 KB, whatever the request claims), the file goes to the data disk, and the row says which file it is. A new photo is
 * a new row and a new address, so a browser never keeps showing the old one. Staff with `produk.ubah` change it; anyone who may see
 * the product in the public catalogue may fetch it (the database policy decides, see migration 0029).
 */
import { withContext, schema as s, type Database } from '@bakulanku/db';
import { PRODUCT_PHOTO_MAX_BYTES, type apiSchema } from '@bakulanku/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyReply } from 'fastify';
import type { z } from 'zod';
import type { PhotoKey, PhotoStorage, PhotoType } from '../photo-storage';
import { sniffPhotoType } from '../photo-storage';
import type { Handler } from './auth';
import { fail } from './errors';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

export interface ProductPhotoDeps extends StoreDeps {
  photos?: PhotoStorage;
}

const OFF = ['foto_belum_aktif', 'Foto belum bisa disimpan di server ini. Hubungi pengelola server.'] as const;
const keyOf = (row: { storeId: string; id: string; contentType: string }): PhotoKey => ({ storeId: row.storeId, id: row.id, type: row.contentType as PhotoType });

/** The bytes of a photo as an answer, or a plain 404. Never JSON, never cached by a shared proxy for a signed-in answer. */
async function sendPhoto(reply: FastifyReply, photos: PhotoStorage, row: { storeId: string; id: string; contentType: string } | undefined, cache: string) {
  const bytes = row ? await photos.load(keyOf(row)) : null;
  if (!row || !bytes) return fail(reply, 404, 'foto_tidak_ada', 'Foto tidak ditemukan.');
  return reply
    .header('content-type', row.contentType)
    .header('content-disposition', 'inline')
    .header('content-security-policy', "default-src 'none'; sandbox")
    .header('x-content-type-options', 'nosniff')
    .header('cache-control', cache)
    .send(bytes);
}

export function productPhotoHandlers(deps: ProductPhotoDeps): Record<string, Handler> {
  const { photos } = deps;
  const audit = (tx: Parameters<Parameters<typeof withContext>[2]>[0], request: Parameters<Handler>[0], action: string, productId: string, detail: object) => {
    const { store, userId } = context(request);
    return tx.insert(s.auditLogs).values({
      actorUserId: userId, actorRole: store.role, action, category: 'pengaturan', storeId: store.storeId,
      objectType: 'produk', objectId: productId, detail,
    });
  };

  return {
    [`PUT ${M}/products/:productId/photo`]: async (request, reply) => {
      if (!photos) return fail(reply, 503, ...OFF);
      const { productId } = request.params as { productId: string };
      const body = request.body as z.infer<typeof apiSchema.productPhotoBody>;
      const bytes = Buffer.from(body.data, 'base64');
      if (bytes.toString('base64') !== body.data) return fail(reply, 400, 'foto_tidak_valid', 'Foto tidak terbaca. Pilih foto lain.');
      if (bytes.length > PRODUCT_PHOTO_MAX_BYTES) {
        return fail(reply, 400, 'foto_terlalu_besar', 'Foto terlalu besar. Pilih foto lain atau kecilkan dulu (maksimal 400 KB).');
      }
      const type = sniffPhotoType(bytes);
      if (!type || type !== body.contentType) return fail(reply, 400, 'foto_tidak_valid', 'Foto harus berupa JPEG atau WebP yang utuh.');

      let saved: PhotoKey | undefined;
      let stale: PhotoKey | undefined;
      let result: unknown;
      try {
        result = await inStore(deps, request, reply, async (tx) => {
          const { store, userId } = context(request);
          // The product row is the lock: two photos for one product cannot race each other.
          const [product] = await tx.select({ id: s.products.id }).from(s.products)
            .where(and(eq(s.products.id, productId), eq(s.products.storeId, store.storeId))).for('update');
          if (!product) throw new Refused(404, 'produk_tidak_ada', 'Barang tidak ditemukan.');
          const [old] = await tx.select().from(s.productPhotos).where(eq(s.productPhotos.productId, productId));
          if (old) {
            await tx.delete(s.productPhotos).where(eq(s.productPhotos.id, old.id));
            stale = keyOf(old);
          }
          const [row] = await tx.insert(s.productPhotos).values({
            storeId: store.storeId, productId, contentType: type, size: bytes.length, createdBy: userId,
          }).returning();
          saved = keyOf(row!);
          await photos.save(saved, bytes);
          await audit(tx, request, 'produk.foto_dipasang', productId, { size: bytes.length, type, replaced: old !== undefined });
          return { photoId: row!.id };
        });
      } catch (error) {
        if (saved) await photos.remove(saved);
        throw error;
      }
      if (reply.sent) {
        if (saved) await photos.remove(saved);
        return reply;
      }
      if (stale) await photos.remove(stale);
      return result;
    },

    [`DELETE ${M}/products/:productId/photo`]: async (request, reply) => {
      if (!photos) return fail(reply, 503, ...OFF);
      const { productId } = request.params as { productId: string };
      let stale: PhotoKey | undefined;
      const result = await inStore(deps, request, reply, async (tx) => {
        const { store } = context(request);
        const [product] = await tx.select({ id: s.products.id }).from(s.products)
          .where(and(eq(s.products.id, productId), eq(s.products.storeId, store.storeId))).for('update');
        if (!product) throw new Refused(404, 'produk_tidak_ada', 'Barang tidak ditemukan.');
        const [old] = await tx.delete(s.productPhotos).where(eq(s.productPhotos.productId, productId)).returning();
        if (old) {
          stale = keyOf(old);
          await audit(tx, request, 'produk.foto_dihapus', productId, { size: old.size });
        }
        return null;
      });
      if (reply.sent) return reply;
      if (stale) await photos.remove(stale);
      return reply.status(204).send(result);
    },

    [`GET ${M}/products/:productId/photo/:photoId`]: async (request, reply) => {
      if (!photos) return fail(reply, 503, ...OFF);
      const { productId, photoId } = request.params as { productId: string; photoId: string };
      const row = await inStore(deps, request, reply, async (tx) => (await tx.select().from(s.productPhotos).where(and(
        eq(s.productPhotos.id, photoId), eq(s.productPhotos.productId, productId), eq(s.productPhotos.storeId, context(request).store.storeId),
      )))[0]);
      if (reply.sent) return reply;
      return sendPhoto(reply, photos, row ?? undefined, 'private, max-age=31536000, immutable');
    },
  };
}

/** The public photo of a catalogue product: the same lookup, with the empty context, so the database policy applies. */
export function publicPhotoHandler(deps: { db: Database; photos?: PhotoStorage }): Handler {
  return async (request, reply) => {
    if (!deps.photos) return fail(reply, 503, ...OFF);
    const { slug, productId, photoId } = request.params as { slug: string; productId: string; photoId: string };
    const row = await withContext(deps.db, {}, async (tx) => (await tx.select({
      id: s.productPhotos.id, storeId: s.productPhotos.storeId, contentType: s.productPhotos.contentType,
    }).from(s.productPhotos).innerJoin(s.stores, eq(s.stores.id, s.productPhotos.storeId))
      .where(and(eq(s.productPhotos.id, photoId), eq(s.productPhotos.productId, productId), eq(s.stores.slug, slug), eq(s.stores.status, 'aktif'))))[0]);
    return sendPhoto(reply, deps.photos, row, 'public, max-age=86400');
  };
}
