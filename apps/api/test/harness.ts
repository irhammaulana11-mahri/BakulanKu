/** A real app on a throwaway database and Redis prefix, with helpers to act as different users. */
import type { PhotoStorage } from '../src/photo-storage';
import type { ProofStorage } from '../src/proof-storage';
import { isNull, sql } from 'drizzle-orm';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOrderGate } from '../src/order-gate';
import { createOtpService } from '../src/otp';
import type { RouteContract } from '../src/routes/contract';
import { createSession } from '../src/session';
import { createTestRedis } from './redis';

export const WEB = 'https://bakulanku.test';

export async function createHarness(options: { waSeal?: { publicKey: string; version: number }; routes?: RouteContract[]; waTest?: boolean; photos?: PhotoStorage; proofs?: ProofStorage } = {}) {
  const t = await createTestDatabase();
  const r = createTestRedis();
  const clock = { now: new Date('2026-12-07T05:00:00Z') };
  /** Codes the app sent by WhatsApp (not through `sent`). */
  const otpSent: { to: string; text: string }[] = [];
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', deliver: async (m) => { otpSent.push(m); } });
  /** WhatsApp messages the app queued. */
  const sent: { to: string; text: string; storeId?: string; kind?: string; orderId?: string }[] = [];
  /** Test jobs for a store's WhatsApp session that were queued; one a minute per store, as in production. */
  const waTests: { storeId: string; to: string }[] = [];
  const cooling = new Map<string, number>();
  const waTest = options.waTest === false ? undefined : {
    enqueue: async (job: { storeId: string; to: string }) => { waTests.push(job); },
    allow: async (storeId: string) => {
      if ((cooling.get(storeId) ?? 0) > clock.now.getTime()) return false;
      cooling.set(storeId, clock.now.getTime() + 60_000);
      return true;
    },
    enqueueGateway: async () => {},
    allowGateway: async () => true,
  };
  const app = await buildApp({ services: { notify: async (message) => { sent.push(message); }, webUrl: WEB, waSeal: options.waSeal, waTest, photos: options.photos, proofs: options.proofs, db: t.app.db, otp, orders: createOrderGate({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: `${r.prefix}pesan:` }), now: () => clock.now }, allowedOrigins: [WEB], routes: options.routes });
  await app.ready();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();

  const vouch = async (storeId: string) => {
    await t.owner.db.insert(s.orders).values({ storeId, buyerName: 'Pembeli lama', buyerPhone: '+6281200000999', source: 'web', status: 'selesai',
      estimatedTotal: 1_000, finalTotal: 1_000, trackingTokenHash: crypto.randomUUID(), createdAt: new Date('2020-01-01T00:00:00Z') }); // long ago, so it counts toward no month
  };

  const cookieFor = async (userId: string) => `__Host-bk_session=${(await createSession(t.app.db, userId, clock.now)).token}`;

  return {
    t, app, clock, s, sent, otpSent, waTests, vouch,
    /** A store with sample rows (see packages/db/test/fixtures), its owner signed in. */
    async store(slug: string, options: { vouched?: boolean } = {}) {
      const store = await createStoreWithData(t.owner.db, slug, market!.id);
      // Most suites are not about the trial of a new store, so a store starts vouched for: one handed-over order of a stranger.
      if (options.vouched !== false) await vouch(store.storeId);
      return { ...store, cookie: await cookieFor(store.owner.id) };
    },
    /** The buyer's number is taken as confirmed, as if the buyer had tapped the button in WhatsApp (the rule itself is in order-safety.test.ts). */
    async confirmNumber(orderId: string) {
      await t.owner.db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.konfirmasi_nomor', '1', true)`);
        await tx.execute(sql`update pesanan set nomor_dikonfirmasi_pada = now() where id = ${orderId} and nomor_dikonfirmasi_pada is null`);
      });
    },
    async member(storeId: string, role: 'karyawan' | 'pembeli', grants: Record<string, boolean> = {}) {
      const user = await createUser(t.owner.db, role === 'karyawan' ? 'Karyawan' : 'Langganan');
      await t.owner.db.insert(s.memberships).values({ userId: user.id, storeId, role, grants });
      return { user, cookie: await cookieFor(user.id) };
    },
    /**
     * These suites are about stores, not about how long a session lasts (that is `session-policy.test.ts`), and several of
     * them move the clock by hours or days. So every session is kept alive at the clock of the moment before each request, and
     * counts as freshly confirmed with a WhatsApp code (W-17d; `reauth.test.ts` covers the confirmation itself).
     */
    async request(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, cookie: string, payload?: object,
      headers: Record<string, string> = {}) {
      await t.owner.db.update(s.sessions).set({ lastActiveAt: clock.now, reauthAt: clock.now, expiresAt: new Date(clock.now.getTime() + 400 * 86_400_000) })
        .where(isNull(s.sessions.revokedAt)); // a revoked session stays revoked
      return app.inject({
        method, url, payload, headers: { cookie, origin: WEB, 'idempotency-key': crypto.randomUUID(), ...headers },
      });
    },
    async close() {
      await app.close();
      await t.drop();
      await r.close();
    },
  };
}
export type Harness = Awaited<ReturnType<typeof createHarness>>;
