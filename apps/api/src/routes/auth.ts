import type { ProofStorage } from '../proof-storage';
import type { PhotoStorage } from '../photo-storage';
import type { OrderGate } from '../order-gate';
import type { TotpGate } from '../totp';
import { withContext, schema as s, type Database } from '@bakulanku/db';
import { PERMISSIONS, REAUTH_WINDOW_MINUTES, SESSION_RULES, apiSchema, newDeviceMessage, hasPermission, isAsleepStall, type Permission } from '@bakulanku/shared';
import { and, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { OtpRateLimitedError, type OtpDelivery, type OtpService } from '../otp';
import { deviceOfRequest } from '../device';
import { createSession, isNewDevice, markReauthenticated, revokeAllSessions, revokeSession, sessionCookieHeader, type SessionUser } from '../session';
import { recordAudit } from '../audit';
import { planOfStore } from '../store-plan';
import { withheldOf } from '../withheld';
import { fail } from './errors';
import type { WaTestService } from '../notifications';
import { codeNotSentYet, codeRefused } from './otp-replies';

export interface Services {
  db: Database;
  otp: OtpService;
  /** Anonymous ordering; without it the order routes answer 501. */
  orders?: OrderGate;
  /** The admins' second factor; without it the code cannot be entered, so admin routes stay closed. */
  totp?: TotpGate;
  /** Asks Redis whether it is there; used by the readiness check. */
  ping?: () => Promise<unknown>;
  /** The clock, so tests can say what "today" is. */
  now?: () => Date;
  /** Puts a WhatsApp message on the notification queue. Required for routes that send one. */
  notify?: (message: OtpDelivery) => Promise<void>;
  /** What the worker last saw of the WhatsApp gateway (counts only); for the admin's first page. */
  waHealth?: (now: Date) => Promise<import('./admin-summary').WaHealth>;
  /** The messages the worker gave up on, newest first (ids and codes only). */
  waFailures?: () => Promise<{ at: number; kind: string | null; storeId: string | null; reason: string }[]>;
  /** PUBLIC_WEB_URL: the base of links in messages. */
  webUrl?: string;
  /** The public key and version the store WhatsApp keys are sealed with; without it they cannot be set. */
  waSeal?: { publicKey: string; version: number };
  /** True on a production server: development-only WhatsApp gateways (outbox) are refused. */
  production?: boolean;
  /** Queue and limit for the test message of a store's own WhatsApp session; without it the test route answers 503. */
  waTest?: WaTestService;
  /** Where product photos are kept; without it the photo routes answer 503. */
  photos?: PhotoStorage;
  /** Where proof of a plan transfer is kept (private); without it the proof routes answer 503. */
  proofs?: ProofStorage;
  /** Keys the hash of the address a merchant signed up from (see `routes/registration.ts`). */
  deviceSecret?: string;
}
/** The list of signed-in devices stays short; the one in use is always part of it. */
const MAX_LISTED_DEVICES = 20;

export type Handler = (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

/** Placeholder until the user tells us their name, e.g. at checkout. */
const NEW_USER_NAME = 'Pengguna';

/** "25 Des 2026 09.15 WIB": the time of a sign-in as the owner reads it. */
const timeInWib = (at: Date) =>
  `${at.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })} ` +
  `${at.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB`;

const toUser = (user: SessionUser) => ({ id: user.id, name: user.name, phone: user.phone, isPlatformAdmin: user.isPlatformAdmin });

async function storesOf(db: Database, userId: string, now: () => Date) {
  const rows = await withContext(db, { userId }, (tx) => tx
    .select({ storeId: s.stores.id, slug: s.stores.slug, name: s.stores.name, goodsCategory: s.stores.goodsCategory, role: s.memberships.role, grants: s.memberships.grants })
    .from(s.memberships).innerJoin(s.stores, eq(s.stores.id, s.memberships.storeId))
    .where(and(eq(s.memberships.userId, userId), inArray(s.memberships.role, ['pemilik', 'karyawan'])))
    .orderBy(s.stores.name));
  // The plan of a stall is its main stall's, read through `paket_toko` from inside each stall.
  return Promise.all(rows.map(async ({ grants, ...store }) => {
    const { plan, withheld } = await withContext(db, { userId, storeId: store.storeId }, async (tx) => ({
      plan: await planOfStore(tx, store.storeId),
      withheld: store.role === 'karyawan' ? await withheldOf(tx, store.storeId, userId) : [],
    }));
    return {
      ...store,
      permissions: PERMISSIONS.filter((p: Permission) => hasPermission({ role: store.role, grants, withheld }, p)),
      plan: plan.plan,
      trialEndsAt: plan.trialEndsAt?.toISOString() ?? null,
      periodEndsAt: plan.periodEndsAt?.toISOString() ?? null,
      parentStoreId: plan.parentStoreId,
      asleep: isAsleepStall(plan.parentStoreId, plan, now()),
    };
  }));
}

const isOwner = async (db: Database, userId: string) => (await withContext(db, { userId }, (tx) =>
  tx.select({ userId: s.memberships.userId }).from(s.memberships)
    .where(and(eq(s.memberships.userId, userId), eq(s.memberships.role, 'pemilik'))).limit(1))).length > 0;

const isAdminNumber = async (db: Database, phone: string) =>
  (await db.execute(sql`select nomor_admin_platform(${phone}) as admin`)).rows[0]?.admin === true;

export function authHandlers({ db, otp, now, deviceSecret, notify, webUrl }: Services): Record<string, Handler> {
  return {
    'POST /v1/auth/otp/request': async (request, reply) => {
      const { phone } = request.body as z.infer<typeof apiSchema.otpRequestBody>;
      // A platform admin signs in with e-mail, password and authenticator code: no code is sent to that number. Everything else
      // (the answer, the wait between requests, the hourly limit) is the same, so it does not tell who is an admin.
      const send = !(await isAdminNumber(db, phone));
      try {
        return await otp.request('login', phone, { send });
      } catch (error) {
        if (!(error instanceof OtpRateLimitedError)) throw error;
        return codeNotSentYet(reply, error);
      }
    },

    'POST /v1/auth/otp/verify': async (request, reply) => {
      const { phone, code } = request.body as z.infer<typeof apiSchema.otpVerifyBody>;
      const check = await otp.verify('login', phone, code);
      if (!check.ok) return codeRefused(reply, check);
      // Never a session for an admin from a WhatsApp code, even for a code that was sent before this rule: same answer as an expired code.
      if (await isAdminNumber(db, phone)) return codeRefused(reply, { ok: false, reason: 'kode_tidak_berlaku' });
      const found = await db.execute(sql`select auth_cari_atau_buat_pengguna(${phone}, ${NEW_USER_NAME}) as id`);
      const device = deviceOfRequest(request, deviceSecret);
      const userId = found.rows[0]!.id as string;
      const stamp = (now ?? (() => new Date()))();
      // Asked before the session is made, or the new session would make the device known.
      // A failed lookup loses the notice, never the sign-in.
      const unseen = notify ? await isNewDevice(db, userId, device.hash).catch(() => false) : false;
      const { token, user, policy, maxAgeSeconds } = await createSession(db, userId, stamp, {}, device);
      reply.header('set-cookie', sessionCookieHeader(token, maxAgeSeconds));
      if (device.setCookie) reply.header('set-cookie', device.setCookie);
      // Only an owner is told. A failure to queue the notice never changes the answer, and nothing about the person goes to the log.
      if (unseen && policy === 'pemilik' && notify) {
        const text = newDeviceMessage({ label: device.label, timeText: timeInWib(stamp), profileUrl: `${webUrl ?? 'http://localhost:3000'}/pedagang/profil` });
        void (async () => notify({ to: user.phone, text, kind: 'keamanan' }))().catch(() => request.log.warn('The new-device notice could not be queued'));
      }
      return { user: toUser(user) };
    },

    // Re-authentication (rule 4, W-17d). Only an owner can be asked: the sensitive permissions cannot be granted to anyone
    // else (`SENSITIVE_PERMISSIONS`), so a code for anyone else would only spend WhatsApp messages. The code goes to the
    // phone of the signed-in user, never to a number the client names.
    'POST /v1/auth/reauth/request': async (request, reply) => {
      const user = request.session!.user;
      if (!(await isOwner(db, user.id))) return fail(reply, 403, 'tidak_diizinkan', 'Konfirmasi kode hanya untuk pemilik toko.');
      try {
        return await otp.request('reauth', user.phone);
      } catch (error) {
        if (!(error instanceof OtpRateLimitedError)) throw error;
        return codeNotSentYet(reply, error);
      }
    },

    'POST /v1/auth/reauth/verify': async (request, reply) => {
      const session = request.session!;
      const { code } = request.body as z.infer<typeof apiSchema.reauthBody>;
      if (!(await isOwner(db, session.user.id))) return fail(reply, 403, 'tidak_diizinkan', 'Konfirmasi kode hanya untuk pemilik toko.');
      const check = await otp.verify('reauth', session.user.phone, code);
      const stamp = (now ?? (() => new Date()))();
      // Written without the code or the phone number (rule 10); a refusal is recorded too, so guessing leaves a trace.
      await recordAudit(db, { userId: session.user.id, role: 'pemilik', action: 'auth.reauth', category: 'akun', result: check.ok ? 'berhasil' : 'ditolak' });
      if (!check.ok) return codeRefused(reply, check);
      await markReauthenticated(db, session, stamp);
      return { reauthUntil: new Date(stamp.getTime() + REAUTH_WINDOW_MINUTES * 60_000).toISOString() };
    },

    'POST /v1/auth/logout': async (request, reply) => {
      if (!request.session) return fail(reply, 401, 'perlu_masuk', 'Silakan masuk dulu.');
      await revokeSession(db, request.session);
      reply.header('set-cookie', sessionCookieHeader('', 0));
      return reply.status(204).send();
    },

    'POST /v1/auth/logout-all': async (request, reply) => {
      await revokeAllSessions(db, request.session!.user.id);
      reply.header('set-cookie', sessionCookieHeader('', 0));
      return reply.status(204).send();
    },

    'GET /v1/auth/sessions': async (request, reply) => {
      const session = request.session;
      if (!session) return fail(reply, 401, 'perlu_masuk', 'Silakan masuk dulu.');
      const stamp = (now ?? (() => new Date()))();
      const rows = await withContext(db, { userId: session.user.id }, (tx) => tx.select({
        id: s.sessions.id, label: s.sessions.deviceLabel, createdAt: s.sessions.createdAt, lastActiveAt: s.sessions.lastActiveAt, tokenHash: s.sessions.tokenHash, policy: s.sessions.policy,
      }).from(s.sessions).where(and(eq(s.sessions.userId, session.user.id), isNull(s.sessions.revokedAt), gt(s.sessions.expiresAt, stamp)))
        .orderBy(desc(s.sessions.createdAt)));
      // The one in use always stays in the list, even when 20 newer ones exist.
      const inUse = rows.filter((row) => row.tokenHash === session.tokenHash);
      // A device idle past the limit of its policy is already refused by the guard, so it is not shown as signed in.
      const stillActive = (row: (typeof rows)[number]) => {
        const idle = SESSION_RULES[row.policy].idleMinutes;
        return idle === null || stamp.getTime() - row.lastActiveAt.getTime() < idle * 60_000;
      };
      const rest = rows.filter((row) => row.tokenHash !== session.tokenHash && stillActive(row)).slice(0, MAX_LISTED_DEVICES - inUse.length);
      const items = [...inUse, ...rest].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((row) => ({
        id: row.id, label: row.label ?? 'Perangkat tidak dikenal', createdAt: row.createdAt.toISOString(),
        lastActiveAt: row.lastActiveAt.toISOString(), current: row.tokenHash === session.tokenHash,
      }));
      return { items };
    },

    'DELETE /v1/auth/sessions/:sessionId': async (request, reply) => {
      const session = request.session;
      if (!session) return fail(reply, 401, 'perlu_masuk', 'Silakan masuk dulu.');
      const { sessionId } = request.params as { sessionId: string };
      const stamp = (now ?? (() => new Date()))();
      // Row-level security limits this to the person's own sessions, so a stranger's id finds nothing, the same as an id that does not exist.
      const ended = await withContext(db, { userId: session.user.id }, (tx) => tx.update(s.sessions)
        .set({ revokedAt: stamp, revokedReason: 'diakhiri_pengguna' })
        .where(and(eq(s.sessions.id, sessionId), eq(s.sessions.userId, session.user.id), isNull(s.sessions.revokedAt), gt(s.sessions.expiresAt, stamp)))
        .returning({ id: s.sessions.id, tokenHash: s.sessions.tokenHash }));
      const audit = { userId: session.user.id, role: session.policy, action: 'sesi.diakhiri', category: 'akun', objectType: 'sesi' } as const;
      if (ended.length === 0) {
        await recordAudit(db, { ...audit, result: 'ditolak', detail: { why: 'tidak_ditemukan' } });
        return fail(reply, 404, 'tidak_ditemukan', 'Perangkat itu tidak ditemukan.');
      }
      const inUse = ended[0]!.tokenHash === session.tokenHash;
      await recordAudit(db, { ...audit, objectId: ended[0]!.id, detail: { inUse } });
      if (inUse) reply.header('set-cookie', sessionCookieHeader('', 0));
      return reply.status(204).send();
    },

    'GET /v1/me': async (request, reply) => {
      if (!request.session) return fail(reply, 401, 'perlu_masuk', 'Silakan masuk dulu.');
      const user = request.session.user;
      return { user: toUser(user), stores: await storesOf(db, user.id, now ?? (() => new Date())) };
    },

    'PATCH /v1/me': async (request, reply) => {
      if (!request.session) return fail(reply, 401, 'perlu_masuk', 'Silakan masuk dulu.');
      const body = request.body as z.infer<typeof apiSchema.userProfileBody>;
      const userId = request.session.user.id;
      const [updated] = await withContext(db, { userId }, (tx) =>
        tx.update(s.users).set({ name: body.name }).where(eq(s.users.id, userId)).returning({
          id: s.users.id,
          name: s.users.name,
          phone: s.users.phone,
          isPlatformAdmin: s.users.isPlatformAdmin,
        }),
      );
      if (!updated) return fail(reply, 404, 'tidak_ditemukan', 'Pengguna tidak ditemukan.');
      return updated;
    },
  };
}
