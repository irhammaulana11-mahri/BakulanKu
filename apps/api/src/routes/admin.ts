/**
 * T09: the admin's queue of merchant registrations, approve and reject. The guard lets only platform admins in;
 * the database checks again (`setujui_pendaftaran`, the `tolak` policy).
 */
import { withContext, schema as s, type Database, type Transaction } from '@bakulanku/db';
import { merchantApprovedMessage, registrationRejectedMessage, slugCandidates, type apiSchema } from '@bakulanku/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { refusalFor } from '../db-errors';
import type { OtpDelivery } from '../otp';
import type { Handler } from './auth';
import type { ProofStorage } from '../proof-storage';
import { Refused, fail } from './errors';

const A = '/v1/admin/merchant-registrations';
const r = s.merchantRegistrations;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Where the approval message sends the new owner; the web app asks a signed-out merchant to log in first. */
const ONBOARDING_PATH = '/pedagang';
const SIGN_UP_PATH = '/daftar';

export interface AdminDeps {
  db: Database;
  now: () => Date;
  /** Puts a WhatsApp message on the notification queue. */
  notify: (message: OtpDelivery) => Promise<void>;
  /** PUBLIC_WEB_URL: the base of links in messages. */
  webUrl: string;
  /** The private disk with the photos of stalls; reading and removing them. */
  proofs?: ProofStorage;
}

const idOf = (request: FastifyRequest) => (request.params as { registrationId: string }).registrationId;
const adminOf = (request: FastifyRequest) => request.session!.user.id;

/** Why a registration that is not waiting for the admin cannot be decided on now. */
async function notWaiting(tx: Transaction, id: string): Promise<Refused> {
  const [current] = await tx.select({ status: r.status }).from(r).where(eq(r.id, id));
  if (!current) return new Refused(404, 'pendaftaran_tidak_ditemukan', 'Pendaftaran tidak ditemukan.');
  if (current.status === 'menunggu_otp') {
    return new Refused(409, 'belum_diverifikasi', 'Pendaftar belum memverifikasi nomor WhatsApp-nya.');
  }
  return new Refused(409, 'sudah_diproses',
    current.status === 'disetujui' ? 'Pendaftaran ini sudah disetujui.' : 'Pendaftaran ini sudah ditolak.');
}

async function asAdmin<T>(deps: AdminDeps, request: FastifyRequest, reply: FastifyReply,
  work: (tx: Transaction) => Promise<T>) {
  try {
    return await withContext(deps.db, { userId: adminOf(request) }, work);
  } catch (error) {
    if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
    const refusal = refusalFor(error);
    if (refusal) return fail(reply, refusal.status, refusal.code, refusal.message);
    throw error;
  }
}

/**
 * Hints for the admin on each waiting application: a store name much like one in the same market (or like another application),
 * a number that was turned down before, a number that ends like another account's or application's. Hints only, never a decision.
 */
async function registrationWarnings(tx: Transaction, ids: string[]) {
  const found = new Map<string, { code: (typeof apiSchema.REGISTRATION_WARNINGS)[number]; detail: string | null }[]>();
  if (ids.length === 0) return found;
  const { rows } = await tx.execute<{ id: string; similar_store: string | null; similar_application: string | null; rejected: number; same_device: boolean; no_point: boolean; alike: boolean }>(sql`
    select r.id,
      (select t.nama from toko t where (r.pasar_id is null or t.pasar_id = r.pasar_id)
          and similarity(lower(t.nama), lower(r.nama_toko)) > case when r.pasar_id is null then 0.85 else 0.6 end limit 1) as similar_store,
      (select x.nama_toko from pendaftaran_pedagang x where x.id <> r.id and x.no_wa <> r.no_wa and x.status <> 'ditolak'
          and similarity(lower(x.nama_toko), lower(r.nama_toko)) > 0.6 limit 1) as similar_application,
      (select count(*)::int from pendaftaran_pedagang x where x.id <> r.id and x.no_wa = r.no_wa and x.status = 'ditolak') as rejected,
      (r.jejak_perangkat is not null and exists (select 1 from pendaftaran_pedagang x where x.id <> r.id and x.no_wa <> r.no_wa
          and x.jejak_perangkat = r.jejak_perangkat and x.dibuat_pada > r.dibuat_pada - interval '24 hours' and x.dibuat_pada < r.dibuat_pada + interval '24 hours')) as same_device,
      (r.lintang is null) as no_point,
      (exists (select 1 from pengguna u where u.no_wa <> r.no_wa and right(u.no_wa, 8) = right(r.no_wa, 8))
        or exists (select 1 from pendaftaran_pedagang x where x.id <> r.id and x.no_wa <> r.no_wa and right(x.no_wa, 8) = right(r.no_wa, 8))) as alike
    from pendaftaran_pedagang r where r.id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`);
  for (const row of rows) {
    const list: { code: (typeof apiSchema.REGISTRATION_WARNINGS)[number]; detail: string | null }[] = [];
    const similar = row.similar_store ?? row.similar_application;
    if (similar) list.push({ code: 'nama_toko_mirip', detail: similar });
    if (row.rejected > 0) list.push({ code: 'nomor_pernah_ditolak', detail: null });
    if (row.alike) list.push({ code: 'nomor_mirip', detail: null });
    if (row.same_device) list.push({ code: 'perangkat_sama', detail: null });
    if (row.no_point) list.push({ code: 'tanpa_titik_lokasi', detail: null });
    found.set(row.id, list);
  }
  return found;
}

export function adminHandlers(deps: AdminDeps): Record<string, Handler> {
  const link = (path: string) => new URL(path, deps.webUrl).href;

  return {
    [`GET ${A}`]: (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const query = request.query as z.infer<typeof apiSchema.adminRegistrationQuery>;
      if (query.cursor !== undefined && !UUID.test(query.cursor)) {
        throw new Refused(400, 'input_tidak_valid', 'Data yang dikirim tidak lengkap atau salah');
      }
      // Oldest first, as a queue. The cursor is the last id seen; its exact timestamp is read in the database.
      const conditions = [eq(r.status, query.status)];
      if (query.cursor) {
        conditions.push(sql`(${r.createdAt}, ${r.id}) > (select dibuat_pada, id from pendaftaran_pedagang where id = ${query.cursor})`);
      }
      // A market the applicant typed has no row in `pasar` yet, so this is a left join: the proposal stands in for it.
      const rows = await tx.select({
        id: r.id, name: r.name, phone: r.phone, storeName: r.storeName, marketName: s.markets.name,
        proposedMarketName: r.proposedMarketName, proposedMarketCity: r.proposedMarketCity,
        goodsCategory: r.goodsCategory, referralCode: r.referralCode, status: r.status,
        otpVerifiedAt: r.otpVerifiedAt, createdAt: r.createdAt, stall: r.stall, latitude: r.latitude, longitude: r.longitude,
        stallPhotoType: r.stallPhotoType,
      }).from(r).leftJoin(s.markets, eq(s.markets.id, r.marketId)).where(and(...conditions))
        .orderBy(asc(r.createdAt), asc(r.id)).limit(query.limit + 1);
      const page = rows.slice(0, query.limit);
      const warnings = await registrationWarnings(tx, page.map((row) => row.id));
      const items = page.map(({ marketName, proposedMarketName, proposedMarketCity, latitude, longitude, stallPhotoType, ...row }) => ({
        ...row, warnings: warnings.get(row.id) ?? [],
        location: latitude !== null && longitude !== null ? { latitude: Number(latitude), longitude: Number(longitude) } : null,
        hasPhoto: stallPhotoType !== null, marketName: marketName ?? proposedMarketName ?? '', customMarketCity: proposedMarketCity,
        isNewMarket: marketName === null,
        otpVerifiedAt: row.otpVerifiedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(),
      }));
      return { items, nextCursor: rows.length > query.limit ? items.at(-1)!.id : null };
    }),

    // Links that no store has, from the name of the application and its market, stall and city; the admin picks one or types another.
    [`GET ${A}/:registrationId/slug-suggestions`]: (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const id = idOf(request);
      const [registration] = await tx.select({
        storeName: r.storeName, stall: r.stall, marketName: s.markets.name, marketCity: s.markets.city, proposedMarketName: r.proposedMarketName, proposedMarketCity: r.proposedMarketCity,
      }).from(r).leftJoin(s.markets, eq(s.markets.id, r.marketId)).where(eq(r.id, id));
      if (!registration) throw new Refused(404, 'pendaftaran_tidak_ditemukan', 'Pendaftaran tidak ditemukan.');
      const candidates = slugCandidates(registration.storeName, {
        market: registration.marketName ?? registration.proposedMarketName, stall: registration.stall, city: registration.marketCity ?? registration.proposedMarketCity,
      });
      const taken = new Set((await tx.select({ slug: s.stores.slug }).from(s.stores).where(inArray(s.stores.slug, candidates))).map((row) => row.slug));
      return { items: candidates.filter((slug) => !taken.has(slug)).slice(0, 5) };
    }),

    [`GET ${A}/:registrationId/photo`]: async (request, reply) => {
      if (!deps.proofs) return fail(reply, 503, 'foto_belum_aktif', 'Foto belum bisa dibaca di server ini. Hubungi pengelola server.');
      const id = idOf(request);
      const type = await withContext(deps.db, { userId: adminOf(request) }, async (tx) => (await tx.select({ type: r.stallPhotoType }).from(r).where(eq(r.id, id)))[0]?.type);
      const bytes = type ? await deps.proofs.load({ storeId: id, id, type: type as 'image/jpeg' }) : null;
      if (!type || !bytes) return fail(reply, 404, 'foto_tidak_ada', 'Foto lapak tidak ditemukan.');
      return reply.header('content-type', type).header('content-disposition', 'inline').header('content-security-policy', "default-src 'none'; sandbox")
        .header('x-content-type-options', 'nosniff').header('cache-control', 'private, no-store').send(bytes);
    },

    [`POST ${A}/:registrationId/approve`]: (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const { slug } = request.body as z.infer<typeof apiSchema.approveBody>;
      const id = idOf(request);
      // A second approval, even at the same moment, waits here for the lock and then finds the status changed. The status is checked
      // too: the admin's update policies also let this lock a registration that has not entered its code yet.
      const [registration] = await tx.select().from(r).where(eq(r.id, id)).for('update');
      if (!registration || registration.status !== 'menunggu_verifikasi') throw await notWaiting(tx, id);
      if ((await tx.execute<{ taken: boolean }>(sql`select nama_toko_dipakai(${registration.storeName}, null) as taken`)).rows[0]?.taken) {
        throw new Refused(409, 'nama_toko_dipakai', 'Nama toko ini sudah dipakai lapak lain. Tolak pendaftaran ini dengan alasan, supaya pendaftar memakai nama yang berbeda.');
      }
      // A store on an admin's number could not be opened from the merchant side (an admin signs in with e-mail, no WhatsApp code).
      if ((await tx.execute<{ admin: boolean }>(sql`select nomor_admin_platform(${registration.phone}) as admin`)).rows[0]?.admin) {
        throw new Refused(409, 'nomor_admin', 'Nomor pendaftar ini dipakai admin platform. Tolak pendaftaran ini dengan alasan, supaya pendaftar memakai nomor lain.');
      }
      // Creates store, owner, 30-day trial and default categories, and writes the audit entry.
      const result = await tx.execute(sql`select setujui_pendaftaran(${id}, ${slug}) as toko_id`);
      const storeId = result.rows[0]!.toko_id as string;
      // Inside the transaction: if the message cannot be queued, nothing is approved and the admin can retry.
      await deps.notify({
        to: registration.phone,
        text: merchantApprovedMessage({ storeName: registration.storeName, link: link(ONBOARDING_PATH) }),
      });
      return { storeId };
    }),

    [`POST ${A}/:registrationId/reject`]: (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
      const id = idOf(request);
      const adminId = adminOf(request);
      const photoType = (await tx.select({ type: r.stallPhotoType }).from(r).where(eq(r.id, id)))[0]?.type;
      const [rejected] = await tx.update(r)
        .set({ status: 'ditolak', rejectionReason: reason, processedBy: adminId, processedAt: deps.now(), stallPhotoType: null })
        .where(and(eq(r.id, id), eq(r.status, 'menunggu_verifikasi'))).returning();
      if (!rejected) throw await notWaiting(tx, id);
      await tx.insert(s.auditLogs).values({
        actorUserId: adminId, actorRole: 'admin_platform', action: 'pendaftaran.ditolak', category: 'akun',
        objectType: 'pendaftaran_pedagang', objectId: id, reason,
      });
      // The photo is only for deciding: a turned-down application keeps none (after the row is committed the file is a leftover at worst).
      if (deps.proofs && photoType) await deps.proofs.remove({ storeId: id, id, type: photoType as 'image/jpeg' });
      await deps.notify({
        to: rejected.phone,
        text: registrationRejectedMessage({ storeName: rejected.storeName, reason, link: link(SIGN_UP_PATH) }),
      });
      // Only set the status here: sending now would answer before the transaction commits.
      reply.status(204);
      return null;
    }),

    // A registration stuck before the WhatsApp code: closed without a message, since that number never proved to be the applicant's.
    [`POST ${A}/:registrationId/cancel`]: (request, reply) => asAdmin(deps, request, reply, async (tx) => {
      const { reason } = request.body as z.infer<typeof apiSchema.reasonBody>;
      const id = idOf(request);
      const adminId = adminOf(request);
      const photoType = (await tx.select({ type: r.stallPhotoType }).from(r).where(eq(r.id, id)))[0]?.type;
      const [cancelled] = await tx.update(r)
        .set({ status: 'ditolak', rejectionReason: reason, processedBy: adminId, processedAt: deps.now(), stallPhotoType: null })
        .where(and(eq(r.id, id), eq(r.status, 'menunggu_otp'))).returning();
      if (!cancelled) {
        const [current] = await tx.select({ status: r.status }).from(r).where(eq(r.id, id));
        if (!current) throw new Refused(404, 'pendaftaran_tidak_ditemukan', 'Pendaftaran tidak ditemukan.');
        if (current.status === 'menunggu_verifikasi') {
          throw new Refused(409, 'sudah_diverifikasi', 'Pendaftar sudah memasukkan kode WhatsApp. Putuskan lewat Setujui atau Tolak.');
        }
        throw new Refused(409, 'sudah_diproses', current.status === 'disetujui' ? 'Pendaftaran ini sudah disetujui.' : 'Pendaftaran ini sudah ditolak.');
      }
      await tx.insert(s.auditLogs).values({
        actorUserId: adminId, actorRole: 'admin_platform', action: 'pendaftaran.dibatalkan', category: 'akun',
        objectType: 'pendaftaran_pedagang', objectId: id, reason,
      });
      if (deps.proofs && photoType) await deps.proofs.remove({ storeId: id, id, type: photoType as 'image/jpeg' });
      reply.status(204);
      return null;
    }),
  };
}
