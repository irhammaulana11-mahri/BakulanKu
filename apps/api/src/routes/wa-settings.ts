/**
 * W-07d stage 3c-2: the store's own WhatsApp session. The API key is sealed with a public key before it is stored, so this
 * code can neither read it back nor open it: only the worker holds the private key. Setting or releasing it is a sensitive
 * action (permission `wa.ubah`): the guard asks for the WhatsApp code first, and the change and its audit row are one
 * transaction. The audit row never holds the key or an old value.
 */
import { schema as s, sealSecret, type Transaction } from '@bakulanku/db';
import { waProviderUsesSession, type apiSchema } from '@bakulanku/shared';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { sessionIsLive } from '../session';
import type { WaTestService } from '../notifications';
import { fail } from './errors';
import type { Handler } from './auth';
import { context, inStore, M, Refused, type StoreDeps } from './store-scope';

type Body = z.infer<typeof apiSchema.waSettingsBody>;
type View = z.infer<typeof apiSchema.waSettings>;

export interface WaSettingsDeps extends StoreDeps {
  seal?: { publicKey: string; version: number };
  test?: WaTestService;
}

const NONE: View = { configured: false, provider: null, sessionId: null, baseUrl: null, timeoutMs: null, status: null, testedAt: null };

async function viewOf(tx: Transaction, storeId: string): Promise<View> {
  // Only the columns the API role may read: the sealed key is not among them.
  const [row] = await tx.select({
    provider: s.storeWaSettings.provider, config: s.storeWaSettings.config, sessionId: s.storeWaSettings.sessionId,
    status: s.storeWaSettings.status, testedAt: s.storeWaSettings.testedAt,
  }).from(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeId));
  if (!row) return NONE;
  return {
    configured: true, provider: row.provider as View['provider'], sessionId: row.sessionId,
    baseUrl: row.config.baseUrl ?? null, timeoutMs: row.config.timeoutMs ?? null,
    status: row.status as View['status'], testedAt: row.testedAt?.toISOString() ?? null,
  };
}

export function waSettingsHandlers(deps: WaSettingsDeps): Record<string, Handler> {
  /** Lock the store so changes of one store are in line, and check the session once more under the lock. */
  const lockStore = async (tx: Transaction, request: Parameters<Handler>[0]) => {
    const { store } = context(request);
    await tx.select({ id: s.stores.id }).from(s.stores).where(eq(s.stores.id, store.storeId)).for('update');
    if (!(await sessionIsLive(tx, request.session!, deps.now()))) {
      throw new Refused(401, 'perlu_masuk', 'Sesi Anda sudah berakhir. Silakan masuk lagi.');
    }
  };

  return {
    [`GET ${M}/wa-settings`]: (request, reply) => inStore(deps, request, reply, (tx) => viewOf(tx, context(request).store.storeId)),

    [`PUT ${M}/wa-settings`]: async (request, reply) => {
      const seal = deps.seal;
      // Checked before a transaction is opened: a server without the key has nothing to do here.
      if (!seal) return fail(reply, 503, 'wa_lapak_belum_aktif', 'WhatsApp lapak belum bisa dipasang di server ini. Hubungi admin.');
      return inStore(deps, request, reply, async (tx) => {
      const { store, userId } = context(request);
      const body = request.body as Body;
      const now = deps.now();
      await lockStore(tx, request);
      const [before] = await tx.select({ id: s.storeWaSettings.storeId }).from(s.storeWaSettings)
        .where(eq(s.storeWaSettings.storeId, store.storeId));
      const sealedKey = sealSecret(body.apiKey, seal.publicKey, { storeId: store.storeId, version: seal.version });
      // The settings that are not secret: only what the owner gave. The key never goes in here (the database refuses any other key).
      const config = { ...(body.baseUrl !== undefined && { baseUrl: body.baseUrl }), ...(body.timeoutMs !== undefined && { timeoutMs: body.timeoutMs }) };
      const sessionId = waProviderUsesSession(body.provider) ? body.sessionId! : null;
      // The database starts every new or changed session as `belum_diuji`, whatever is written here.
      await tx.insert(s.storeWaSettings).values({
        storeId: store.storeId, provider: body.provider, sessionId, config, sealedKey, keyVersion: seal.version, updatedAt: now, updatedBy: userId,
      }).onConflictDoUpdate({
        target: s.storeWaSettings.storeId,
        set: { provider: body.provider, sessionId, config, sealedKey, keyVersion: seal.version, updatedAt: now, updatedBy: userId },
      });
      await tx.insert(s.auditLogs).values({
        actorUserId: userId, actorRole: store.role, action: 'wa.dipasang', category: 'pengaturan', storeId: store.storeId,
        objectType: 'wa_toko', objectId: store.storeId,
        // No key and no earlier value: whether this is the first time, which gateway, and whether an own address was given.
        detail: { firstTime: !before, keyVersion: seal.version, provider: body.provider, ownAddress: body.baseUrl !== undefined },
      });
      return viewOf(tx, store.storeId);
      });
    },

    [`DELETE ${M}/wa-settings`]: (request, reply) => inStore(deps, request, reply, async (tx) => {
      const { store, userId } = context(request);
      await lockStore(tx, request);
      const removed = await tx.delete(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, store.storeId))
        .returning({ id: s.storeWaSettings.storeId });
      // Releasing nothing is not an event: the answer is the same and no audit row is written.
      if (removed.length > 0) {
        await tx.insert(s.auditLogs).values({
          actorUserId: userId, actorRole: store.role, action: 'wa.dilepas', category: 'pengaturan', storeId: store.storeId,
          objectType: 'wa_toko', objectId: store.storeId, detail: {},
        });
      }
      return NONE;
    }),

    [`POST ${M}/wa-settings/test`]: async (request, reply) => {
      const test = deps.test;
      if (!test) return fail(reply, 503, 'wa_lapak_belum_aktif', 'Uji WhatsApp lapak belum bisa dijalankan di server ini. Hubungi admin.');
      const { store } = context(request);
      const settings = await inStore(deps, request, reply, (tx) => viewOf(tx, store.storeId));
      if (reply.sent) return reply;
      if (!(settings as View).configured) {
        return fail(reply, 409, 'wa_belum_dipasang', 'Pasang sesi WhatsApp lapak dulu, baru diuji.');
      }
      if (!(await test.allow(store.storeId))) {
        return fail(reply, 429, 'terlalu_sering', 'Uji WhatsApp baru saja dijalankan. Tunggu semenit lalu coba lagi.');
      }
      // The message goes to the signed-in owner's own number, never to a number the request names.
      await test.enqueue({ storeId: store.storeId, to: request.session!.user.phone });
      return reply.status(202).send({ queued: true });
    },
  };
}
