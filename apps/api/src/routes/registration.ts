/**
 * T07: markets and merchant sign-up. Public routes; a registration is reached only through its random id,
 * which the sign-up answer hands out, so the database context is that id (see the policies on
 * `pendaftaran_pedagang`).
 *
 * A number that already waits for the admin is refused when its code is checked, not at sign-up: only the
 * owner of the number learns it, and sign-up answers the same for every number.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { withContext, schema as s, type Database, type Transaction } from '@bakulanku/db';
import { PROOF_MAX_BYTES, type apiSchema } from '@bakulanku/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { NAME_TAKEN, refusalFor } from '../db-errors';
import { OtpRateLimitedError, type OtpService } from '../otp';
import type { Handler } from './auth';
import { Refused, fail } from './errors';
import { codeNotSentYet, codeRefused } from './otp-replies';
import { sniffProofType, type ProofStorage } from '../proof-storage';

const R = '/v1/merchant-registrations';
const r = s.merchantRegistrations;

export interface RegistrationDeps {
  db: Database;
  otp: OtpService;
  now: () => Date;
  /** Where the photo of the stall goes (the same private disk as proofs of payment). Without it, sign-up is closed: the photo is required. */
  proofs?: ProofStorage;
  /** Keys the hash of the address that signed up, so the address itself is never kept. */
  deviceSecret?: string;
}

type Registration = typeof r.$inferSelect;
const statusOf = (registration: Registration) => ({
  status: registration.status, storeName: registration.storeName, rejectionReason: registration.rejectionReason,
});

async function findRegistration(tx: Transaction, id: string): Promise<Registration> {
  const [registration] = await tx.select().from(r).where(eq(r.id, id));
  if (!registration) throw new Refused(404, 'pendaftaran_tidak_ditemukan', 'Pendaftaran tidak ditemukan.');
  return registration;
}

/** Runs `work` as this registration and turns refusals, from us, the code service or the database, into answers. */
async function asRegistration<T>(deps: RegistrationDeps, reply: FastifyReply, registrationId: string,
  work: (tx: Transaction) => Promise<T>) {
  try {
    return await withContext(deps.db, { registrationId }, work);
  } catch (error) {
    if (error instanceof Refused) return fail(reply, error.status, error.code, error.answer);
    if (error instanceof OtpRateLimitedError) return codeNotSentYet(reply, error);
    const refusal = refusalFor(error);
    if (refusal) return fail(reply, refusal.status, refusal.code, refusal.message);
    throw error;
  }
}

/** One hash per address and day-agnostic: the admin sees that several applications came from one place, never the address. */
const traceOf = (secret: string, ip: string) => createHmac('sha256', secret).update(`perangkat:${ip}`).digest('hex').slice(0, 32);
const photoKey = (id: string, type: 'image/jpeg' | 'image/png' | 'image/webp') => ({ storeId: id, id, type });

const idOf = (request: FastifyRequest) => (request.params as { registrationId: string }).registrationId;

export function registrationHandlers(deps: RegistrationDeps): Record<string, Handler> {
  return {
    'GET /v1/markets': async () => ({
      items: await withContext(deps.db, {}, (tx) => tx
        .select({ id: s.markets.id, name: s.markets.name, city: s.markets.city }).from(s.markets)
        .orderBy(asc(s.markets.name), asc(s.markets.id))),
    }),

    [`POST ${R}`]: async (request, reply) => {
      const body = request.body as z.infer<typeof apiSchema.registrationBody>;
      const registrationId = randomUUID();
      return asRegistration(deps, reply, registrationId, async (tx) => {
        // A stall name is one stall's: the names of stalls are public anyway, so saying that it is taken tells nothing new.
        if ((await tx.execute<{ taken: boolean }>(sql`select nama_toko_dipakai(${body.storeName}, null) as taken`)).rows[0]?.taken) {
          throw new Refused(409, 'nama_toko_dipakai', NAME_TAKEN);
        }
        // A listed market must exist; a typed one is only kept as a proposal, and the admin makes it on approval.
        let market: { marketId: string } | { proposedMarketName: string; proposedMarketCity: string };
        if ('marketId' in body) {
          const [found] = await tx.select({ id: s.markets.id }).from(s.markets).where(eq(s.markets.id, body.marketId));
          if (!found) throw new Refused(400, 'pasar_tidak_ditemukan', 'Lokasi tidak ditemukan. Pilih lokasi dari daftar.');
          market = { marketId: body.marketId };
        } else {
          market = { proposedMarketName: body.customMarketName, proposedMarketCity: body.customMarketCity };
        }
        await tx.insert(r).values({
          id: registrationId, name: body.name, phone: body.phone, storeName: body.storeName, ...market,
          goodsCategory: body.goodsCategory, referralCode: body.referralCode || null, stall: body.stall,
          latitude: body.location?.latitude.toFixed(6), longitude: body.location?.longitude.toFixed(6),
          deviceTrace: traceOf(deps.deviceSecret ?? 'dev-only-device-secret', request.ip),
        });
        // No code yet: it is sent after the photo is in (`POST …/otp`), so a sign-up that stops at the first step costs no message.
        reply.status(201);
        return { registrationId };
      });
    },

    [`POST ${R}/:registrationId/otp`]: (request, reply) =>
      asRegistration(deps, reply, idOf(request), async (tx) => {
        const registration = await findRegistration(tx, idOf(request));
        if (registration.status !== 'menunggu_otp') {
          throw new Refused(409, 'sudah_terverifikasi', 'Nomor ini sudah diverifikasi, tidak perlu kode lagi.');
        }
        // The code is the last step: without the photo of the stall it is not sent (and could not be used: see verify).
        if (!registration.stallPhotoType) throw new Refused(409, 'foto_belum_ada', 'Foto lapak belum dikirim. Kirim satu foto lapak Anda dulu.');
        return deps.otp.request('pendaftaran', registration.phone);
      }),

    [`POST ${R}/:registrationId/photo`]: async (request, reply) => {
      if (!deps.proofs) return fail(reply, 503, 'foto_belum_aktif', 'Foto belum bisa disimpan di server ini. Hubungi pengelola server.');
      const proofs = deps.proofs;
      const body = request.body as z.infer<typeof apiSchema.stallPhotoBody>;
      const bytes = Buffer.from(body.data, 'base64');
      if (bytes.toString('base64') !== body.data) return fail(reply, 400, 'foto_tidak_valid', 'Foto tidak terbaca. Pilih foto lain.');
      if (bytes.length > PROOF_MAX_BYTES) return fail(reply, 400, 'foto_terlalu_besar', 'Foto terlalu besar. Maksimal 5 MB.');
      const type = sniffProofType(bytes);
      if (!type || type === 'application/pdf' || type !== body.contentType) return fail(reply, 400, 'foto_tidak_valid', 'Berkas harus berupa foto JPEG, PNG, atau WebP yang utuh.');
      const id = idOf(request);
      let saved: ReturnType<typeof photoKey> | undefined;
      let replaced: ReturnType<typeof photoKey> | undefined;
      try {
        await asRegistration(deps, reply, id, async (tx) => {
          const registration = await findRegistration(tx, id);
          if (registration.status !== 'menunggu_otp') throw new Refused(409, 'sudah_terverifikasi', 'Pendaftaran ini sudah masuk antrean, foto tidak bisa diganti lagi.');
          if (registration.stallPhotoType) replaced = photoKey(id, registration.stallPhotoType as 'image/jpeg');
          saved = photoKey(id, type);
          await proofs.save(saved, bytes);
          await tx.update(r).set({ stallPhotoType: type }).where(eq(r.id, id));
        });
        if (reply.sent) { if (saved) await proofs.remove(saved); return reply; }
        if (replaced && replaced.type !== type) await proofs.remove(replaced);
        return reply.status(204).send();
      } catch (error) {
        if (saved) await proofs.remove(saved);
        throw error;
      }
    },

    [`POST ${R}/:registrationId/verify`]: (request, reply) =>
      asRegistration(deps, reply, idOf(request), async (tx) => {
        const { code } = request.body as z.infer<typeof apiSchema.registrationVerifyBody>;
        const registration = await findRegistration(tx, idOf(request));
        // A repeat after a lost answer: the number is already proven, so just tell where it stands.
        if (registration.status !== 'menunggu_otp') return statusOf(registration);
        // Before the code is spent: a sign-up with no photo of the stall does not reach the admin.
        if (!registration.stallPhotoType) throw new Refused(409, 'foto_belum_ada', 'Foto lapak belum dikirim. Kirim satu foto lapak Anda dulu.');
        const check = await deps.otp.verify('pendaftaran', registration.phone, code);
        if (!check.ok) return codeRefused(reply, check);
        // Only after the code: whoever typed a number in the form cannot use sign-up to find out which numbers are admins, but the owner of
        // the number (who got the code) is told why it cannot be a store. An admin signs in with e-mail, so a store on this number could
        // never be opened from the merchant side.
        if ((await tx.execute<{ admin: boolean }>(sql`select nomor_admin_platform(${registration.phone}) as admin`)).rows[0]?.admin) {
          throw new Refused(409, 'nomor_admin', 'Nomor ini dipakai admin platform dan tidak bisa mendaftar sebagai pedagang. Daftar dengan nomor lain.');
        }
        // The database refuses a second registration waiting for the admin on the same number.
        const [updated] = await tx.update(r).set({ status: 'menunggu_verifikasi', otpVerifiedAt: deps.now() })
          .where(and(eq(r.id, registration.id), eq(r.status, 'menunggu_otp'))).returning();
        return statusOf(updated ?? await findRegistration(tx, registration.id));
      }),

    [`GET ${R}/:registrationId`]: (request, reply) =>
      asRegistration(deps, reply, idOf(request), async (tx) => statusOf(await findRegistration(tx, idOf(request)))),
  };
}
