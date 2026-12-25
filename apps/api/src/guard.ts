/**
 * Access checks taken from the route contract, run before input validation so that someone without
 * access learns nothing about a route's input. Order: session (401), admin and its second factor (403), store membership
 * (404, so other stores cannot be probed), permission (403, audited when sensitive), plan (403).
 *
 * Not checked here, by design: features of public routes (the handler reads the store's plan through a
 * database function, T17) and `fieldFeatures` (they depend on the body; handlers call `requireFeature`).
 */
import { withContext, schema as s, type Database } from '@bakulanku/db';
import {
  PLAN_LABELS, SENSITIVE_PERMISSIONS, canUse, hasPermission, isAsleepStall, isSensitive, lowestPlanWith,
  type Feature, type Membership, type Plan,
} from '@bakulanku/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { recordAudit } from './audit';
import { planOfStore } from './store-plan';
import { withheldOf } from './withheld';
import { SESSION_COOKIE, readCookie, reauthIsFresh } from './session';
import type { RouteContract } from './routes/contract';
import { fail } from './routes/errors';
import { totpIsFresh } from './totp';

export interface StoreAccess extends Membership {
  storeId: string;
  plan: Plan;
  trialEndsAt: Date | null;
  periodEndsAt: Date | null;
  /** The main stall of this stall; null for a main stall. */
  parentStoreId: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the guard on store routes: the caller's membership and the store's plan. */
    store: StoreAccess | null;
  }
}

/** Writes that still work in a sleeping stall: they only remove access. */
const ALLOWED_WHILE_ASLEEP = new Set(['DELETE /v1/merchant/stores/:storeId/staff/:staffUserId', 'DELETE /v1/merchant/stores/:storeId/wa-settings']);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadStoreAccess(db: Database, userId: string, storeId: string): Promise<StoreAccess | null> {
  return withContext(db, { userId, storeId }, async (tx) => {
    const [membership] = await tx.select().from(s.memberships).where(and(
      eq(s.memberships.storeId, storeId), eq(s.memberships.userId, userId),
      inArray(s.memberships.role, ['pemilik', 'karyawan'])));
    if (!membership) return null;
    const withheld = membership.role === 'karyawan' ? await withheldOf(tx, storeId, userId) : [];
    return { storeId, role: membership.role, grants: membership.grants, withheld, ...(await planOfStore(tx, storeId)) };
  });
}

export const planRefusal = (reply: FastifyReply, feature: Feature) => fail(reply, 403, 'fitur_paket',
  `Fitur ini ada di paket ${PLAN_LABELS[lowestPlanWith(feature)]}. Naikkan paket untuk memakainya.`);

/** For checks that depend on the request body, e.g. a product with extra units needs `multi_unit`. */
export function requireFeature(request: FastifyRequest, reply: FastifyReply, feature: Feature, now: Date = new Date()): boolean {
  if (request.store && canUse(feature, request.store, now)) return true;
  void planRefusal(reply, feature);
  return false;
}

/** Same code either way; the words differ so someone whose session ran out is not told they never signed in. */
const signedOutMessage = (request: FastifyRequest) => readCookie(request.headers.cookie, SESSION_COOKIE)
  ? 'Sesi Anda sudah berakhir. Silakan masuk lagi.'
  : 'Silakan masuk dulu.';

export function guardFor(route: RouteContract, db: Database | undefined, now: () => Date = () => new Date()) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (route.auth === 'public') return;
    const session = request.session;
    if (route.auth === 'orderToken') {
      if (session || request.headers['x-order-token']) return;
      return fail(reply, 401, 'perlu_masuk', 'Buka lagi link pesanan dari WhatsApp, atau masuk dulu.');
    }
    if (!session && request.sessionReplaced) return fail(reply, 401, 'sesi_diganti', 'Akun Anda masuk di perangkat lain. Silakan masuk lagi.');
    if (!session) return fail(reply, 401, 'perlu_masuk', signedOutMessage(request));
    if (route.auth === 'admin' && !session.user.isPlatformAdmin) {
      return fail(reply, 403, 'tidak_diizinkan', 'Halaman ini khusus admin.');
    }
    if (route.auth === 'admin' && !route.beforeTotp && !totpIsFresh(session.totpAt, now())) {
      return fail(reply, 403, 'perlu_totp', 'Masukkan kode dari aplikasi authenticator dulu.');
    }
    if (!route.url.includes(':storeId')) return;

    const storeId = (request.params as { storeId?: string }).storeId ?? '';
    const access = db && UUID.test(storeId) ? await loadStoreAccess(db, session.user.id, storeId) : null;
    if (!access) return fail(reply, 404, 'toko_tidak_ditemukan', 'Toko tidak ditemukan.');
    request.store = access;


    if (route.permission && !hasPermission(access, route.permission)) {
      if (db && isSensitive(route.permission)) {
        await recordAudit(db, {
          userId: session.user.id, role: access.role, action: route.permission, result: 'ditolak',
          category: SENSITIVE_PERMISSIONS[route.permission], storeId,
          detail: { method: route.method, route: route.url },
        });
      }
      return fail(reply, 403, 'tidak_diizinkan', 'Anda belum diberi izin untuk ini. Minta ke pemilik toko.');
    }
    // A further stall whose main stall left Juragan only shows what it has: nothing new is written there. After the permission
    // check, so a refused sensitive attempt is still audited and an employee is not told about the plan. Taking an employee away
    // and letting go of the stall's WhatsApp session stay possible: they only close access.
    if (route.method !== 'GET' && !ALLOWED_WHILE_ASLEEP.has(`${route.method} ${route.url}`) && isAsleepStall(access.parentStoreId, access, now())) {
      return fail(reply, 409, 'lapak_tidur', 'Lapak ini sedang tidur karena paket Juragan tidak aktif. Data tetap bisa dilihat. Aktifkan lagi paket Juragan untuk memakainya.');
    }
    if (route.feature && !canUse(route.feature, access, now())) return planRefusal(reply, route.feature);
    // Last, after the plan (an owner is not asked for a code for something the plan refuses anyway). Read-only GETs
    // (such as opening the stock-take list or previewing a past opname) never ask for OTP on page load.
    if (route.method !== 'GET' && route.permission && isSensitive(route.permission) && !reauthIsFresh(session.reauthAt, now())) {
      return fail(reply, 403, 'reauth_required', 'Konfirmasi dulu dengan kode WhatsApp yang kami kirim ke nomor Anda.');
    }
  };
}
