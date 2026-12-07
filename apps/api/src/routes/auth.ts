import type { OrderGate } from '../order-gate';
import { withContext, schema as s, type Database } from '@bakulanku/db';
import { PERMISSIONS, apiSchema, hasPermission, type Permission } from '@bakulanku/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { OtpRateLimitedError, type OtpService } from '../otp';
import { SESSION_DAYS, createSession, revokeSession, sessionCookieHeader, type SessionUser } from '../session';
import { fail } from './errors';

export interface Services {
  db: Database;
  otp: OtpService;
  /** Anonymous ordering; without it the order routes answer 501. */
  orders?: OrderGate;
  /** The clock, so tests can say what "today" is. */
  now?: () => Date;
}
export type Handler = (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

/** Placeholder until the user tells us their name, e.g. at checkout. */
const NEW_USER_NAME = 'Pengguna';

const waitMessage = (seconds: number) => seconds < 120
  ? `Tunggu ${seconds} detik sebelum minta kode lagi.`
  : `Sudah terlalu sering minta kode. Coba lagi sekitar ${Math.ceil(seconds / 60)} menit lagi.`;

const toUser = (user: SessionUser) => ({ id: user.id, name: user.name, phone: user.phone, isPlatformAdmin: user.isPlatformAdmin });

async function storesOf(db: Database, userId: string) {
  const rows = await withContext(db, { userId }, (tx) => tx
    .select({ storeId: s.stores.id, slug: s.stores.slug, name: s.stores.name, role: s.memberships.role, grants: s.memberships.grants })
    .from(s.memberships).innerJoin(s.stores, eq(s.stores.id, s.memberships.storeId))
    .where(and(eq(s.memberships.userId, userId), inArray(s.memberships.role, ['pemilik', 'karyawan'])))
    .orderBy(s.stores.name));
  // Subscriptions are only visible from inside each store.
  return Promise.all(rows.map(async ({ grants, ...store }) => {
    const [subscription] = await withContext(db, { userId, storeId: store.storeId }, (tx) =>
      tx.select().from(s.subscriptions).where(eq(s.subscriptions.storeId, store.storeId)));
    return {
      ...store,
      permissions: PERMISSIONS.filter((p: Permission) => hasPermission({ role: store.role, grants }, p)),
      plan: subscription?.plan ?? 'pemula',
      trialEndsAt: subscription?.trialEndsAt?.toISOString() ?? null,
    };
  }));
}

export function authHandlers({ db, otp }: Services): Record<string, Handler> {
  return {
    'POST /v1/auth/otp/request': async (request, reply) => {
      const { phone } = request.body as z.infer<typeof apiSchema.otpRequestBody>;
      try {
        return await otp.request('login', phone);
      } catch (error) {
        if (!(error instanceof OtpRateLimitedError)) throw error;
        reply.header('retry-after', error.retryAfterSeconds);
        return fail(reply, 429, 'terlalu_sering', waitMessage(error.retryAfterSeconds));
      }
    },

    'POST /v1/auth/otp/verify': async (request, reply) => {
      const { phone, code } = request.body as z.infer<typeof apiSchema.otpVerifyBody>;
      const check = await otp.verify('login', phone, code);
      if (!check.ok) {
        if (check.reason === 'kode_salah') {
          return fail(reply, 400, 'kode_salah', `Kode salah. Masih bisa coba ${check.attemptsLeft} kali lagi.`);
        }
        return fail(reply, 400, 'kode_tidak_berlaku', check.reason === 'terlalu_banyak_percobaan'
          ? 'Terlalu banyak salah. Minta kode baru.'
          : 'Kode sudah tidak berlaku. Minta kode baru.');
      }
      const found = await db.execute(sql`select auth_cari_atau_buat_pengguna(${phone}, ${NEW_USER_NAME}) as id`);
      const { token, user } = await createSession(db, found.rows[0]!.id as string);
      reply.header('set-cookie', sessionCookieHeader(token, SESSION_DAYS * 86_400));
      return { user: toUser(user) };
    },

    'POST /v1/auth/logout': async (request, reply) => {
      if (!request.session) return fail(reply, 401, 'perlu_masuk', 'Silakan masuk dulu.');
      await revokeSession(db, request.session);
      reply.header('set-cookie', sessionCookieHeader('', 0));
      return reply.status(204).send();
    },

    'GET /v1/me': async (request, reply) => {
      if (!request.session) return fail(reply, 401, 'perlu_masuk', 'Silakan masuk dulu.');
      const user = request.session.user;
      return { user: toUser(user), stores: await storesOf(db, user.id) };
    },
  };
}
