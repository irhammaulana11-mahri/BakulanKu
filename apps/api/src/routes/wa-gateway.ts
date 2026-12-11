/**
 * The platform's WhatsApp gateways (admin page "Pengaturan WhatsApp"). The API key is sealed with a public key before it is
 * stored, so this code can neither read it back nor open it: only the worker holds the private key. The database keeps a changed
 * gateway untested and off, lets only a tested one be switched on, and audits each change without the key.
 */
import { schema as s, sealSecret } from '@bakulanku/db';
import { WA_GATEWAYS, WA_PROVIDER_IDS, waProviderConfig, waProviderUsesSession, type apiSchema, type WaProviderId } from '@bakulanku/shared';
import { eq, ne } from 'drizzle-orm';
import type { z } from 'zod';
import type { Handler } from './auth';
import { fail, Refused } from './errors';
import { asAdmin, type AdminDeps } from './admin-common';
import type { WaTestService } from '../notifications';
import type { Transaction } from '@bakulanku/db';

type Id = (typeof WA_GATEWAYS)[number]['id'];
type View = z.infer<typeof apiSchema.waGateway>;
type List = z.infer<typeof apiSchema.waGatewayList>;
const g = s.waGateways;
const URL_PATH = '/v1/admin/wa-gateways';

export interface WaGatewayDeps extends AdminDeps {
  now: () => Date;
  seal?: { publicKey: string; version: number };
  test?: WaTestService;
  production: boolean;
}

/** Only the columns the API role may read: the sealed key is not among them. */
const columns = {
  id: g.provider, active: g.active, baseUrl: g.baseUrl, sessionId: g.sessionId, timeoutMs: g.timeoutMs, keyVersion: g.keyVersion,
  status: g.status, testedAt: g.testedAt,
};

async function listOf(tx: Transaction, production: boolean): Promise<List> {
  const rows = await tx.select(columns).from(g);
  const gateways = WA_GATEWAYS.map((entry): View => {
    const row = rows.find((r) => r.id === entry.id);
    const available = entry.available && !(entry.devOnly && production);
    return {
      id: entry.id, available, devOnly: entry.devOnly, configured: Boolean(row),
      baseUrl: row?.baseUrl ?? null, sessionId: row?.sessionId ?? null, timeoutMs: row?.baseUrl ? row.timeoutMs : null,
      keySet: row?.keyVersion != null, status: (row?.status as View['status']) ?? null,
      testedAt: row?.testedAt?.toISOString() ?? null, active: row?.active ?? false,
    };
  });
  return { activeId: gateways.find((x) => x.active)?.id ?? null, gateways };
}

export function waGatewayHandlers(deps: WaGatewayDeps): Record<string, Handler> {
  const gatewayOf = (request: Parameters<Handler>[0]) => (request.params as { gatewayId: Id }).gatewayId;
  const entryOf = (id: Id) => WA_GATEWAYS.find((x) => x.id === id)!;
  /** What can be set up and used on this server. */
  const usable = (id: Id) => entryOf(id).available && !(entryOf(id).devOnly && deps.production);
  /** The gateways that are set up with an address and a key (the rest have nothing to fill in). */
  const keyed = (id: Id): id is Id & WaProviderId => (WA_PROVIDER_IDS as readonly string[]).includes(id);

  return {
    [`GET ${URL_PATH}`]: async (request, reply) => asAdmin(deps, request, reply, (tx) => listOf(tx, deps.production)),

    [`PUT ${URL_PATH}/:gatewayId`]: async (request, reply) => {
      const id = gatewayOf(request);
      const body = request.body as z.infer<typeof apiSchema.waGatewayBody>;
      if (!keyed(id)) return fail(reply, 409, 'gateway_tanpa_pengaturan', 'Gateway ini tidak memakai alamat dan kunci. Tidak ada yang perlu diisi.');
      // What this gateway needs, and nothing else: StarSender takes no session id, and without an address it uses its own.
      const config = waProviderConfig(id).safeParse({
        ...(body.baseUrl !== undefined && { baseUrl: body.baseUrl }),
        ...(waProviderUsesSession(id) && { sessionId: body.sessionId }),
        timeoutMs: body.timeoutMs,
      });
      if (!config.success || (!waProviderUsesSession(id) && body.sessionId !== undefined)) {
        return fail(reply, 400, 'data_tidak_valid', id === 'wazap' ? 'Isi alamat API dan ID sesi dengan benar.' : id === 'watzap' ? 'Isi Number Key dengan benar, dan periksa alamat serta batas waktunya.' : 'Pengaturan gateway ini belum benar. Periksa alamat dan batas waktunya.');
      }
      if (body.apiKey && !deps.seal) {
        return fail(reply, 503, 'wa_lapak_belum_aktif', 'Kunci gateway belum bisa disimpan di server ini (kunci penyegel belum dipasang). Hubungi pengelola server.');
      }
      return asAdmin(deps, request, reply, async (tx, adminId) => {
        const [before] = await tx.select(columns).from(g).where(eq(g.provider, id));
        if (!before && !body.apiKey) throw new Refused(400, 'kunci_wajib', 'Isi kunci API untuk pengaturan pertama.');
        const now = deps.now();
        const values = {
          baseUrl: config.data.baseUrl, sessionId: waProviderUsesSession(id) ? body.sessionId : null, timeoutMs: config.data.timeoutMs, updatedAt: now, updatedBy: adminId,
          ...(body.apiKey && deps.seal && { sealedKey: sealSecret(body.apiKey, deps.seal.publicKey, { storeId: `gateway:${id}`, version: deps.seal.version }), keyVersion: deps.seal.version }),
        };
        await tx.insert(g).values({ provider: id, ...values }).onConflictDoUpdate({ target: g.provider, set: values });
        return listOf(tx, deps.production);
      });
    },

    [`POST ${URL_PATH}/:gatewayId/test`]: async (request, reply) => {
      const id = gatewayOf(request);
      const test = deps.test;
      if (!test) return fail(reply, 503, 'wa_lapak_belum_aktif', 'Uji gateway belum bisa dijalankan di server ini. Hubungi pengelola server.');
      if (!keyed(id)) return fail(reply, 409, 'gateway_tanpa_pengaturan', 'Gateway ini tidak perlu diuji.');
      const list = await asAdmin(deps, request, reply, (tx) => listOf(tx, deps.production));
      if (reply.sent) return reply;
      if (!(list as List).gateways.find((x) => x.id === id)?.keySet) return fail(reply, 409, 'gateway_belum_diisi', 'Isi pengaturan dan kunci gateway dulu, baru diuji.');
      if (!(await test.allowGateway(id))) return fail(reply, 429, 'terlalu_sering', 'Uji baru saja dijalankan. Tunggu semenit lalu coba lagi.');
      // The message goes to the signed-in admin's own number, never to a number the request names.
      await test.enqueueGateway({ gateway: id, to: request.session!.user.phone });
      return reply.status(202).send({ queued: true });
    },

    [`POST ${URL_PATH}/:gatewayId/activate`]: async (request, reply) => {
      const id = gatewayOf(request);
      if (!entryOf(id).available) return fail(reply, 409, 'gateway_belum_tersedia', 'Gateway ini belum tersedia.');
      if (!usable(id)) return fail(reply, 409, 'gateway_hanya_pengembangan', 'Gateway ini hanya untuk pengembangan dan tidak boleh dipakai di server produksi.');
      return asAdmin(deps, request, reply, async (tx, adminId) => {
        // Outbox has nothing to fill in, so switching it on is also what creates it.
        if (id === 'outbox') await tx.insert(g).values({ provider: id, updatedBy: adminId }).onConflictDoNothing();
        const [row] = await tx.select(columns).from(g).where(eq(g.provider, id));
        if (!row) throw new Refused(409, 'gateway_belum_diisi', 'Isi pengaturan gateway ini dulu, lalu uji.');
        if (id !== 'outbox' && row.status !== 'terhubung') {
          throw new Refused(409, 'gateway_belum_diuji', 'Gateway ini belum lolos uji dengan pengaturannya yang sekarang. Uji dulu sebelum dipakai.');
        }
        const now = deps.now();
        await tx.update(g).set({ active: false, updatedAt: now, updatedBy: adminId }).where(ne(g.provider, id));
        await tx.update(g).set({ active: true, updatedAt: now, updatedBy: adminId }).where(eq(g.provider, id));
        return listOf(tx, deps.production);
      });
    },

    [`POST ${URL_PATH}/deactivate`]: async (request, reply) => asAdmin(deps, request, reply, async (tx, adminId) => {
      await tx.update(g).set({ active: false, updatedAt: deps.now(), updatedBy: adminId }).where(eq(g.active, true));
      return listOf(tx, deps.production);
    }),
  };
}
