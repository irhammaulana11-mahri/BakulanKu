/** A real app on a throwaway database and Redis prefix, with helpers to act as different users. */
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOrderGate } from '../src/order-gate';
import { createOtpService } from '../src/otp';
import { createSession } from '../src/session';
import { createTestRedis } from './redis';

export const WEB = 'https://bakulanku.test';

export async function createHarness() {
  const t = await createTestDatabase();
  const r = createTestRedis();
  const clock = { now: new Date('2026-12-07T05:00:00Z') };
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', deliver: async () => {} });
  /** WhatsApp messages the app queued. */
  const sent: { to: string; text: string }[] = [];
  const app = await buildApp({ services: { notify: async (message) => { sent.push(message); }, webUrl: WEB,  db: t.app.db, otp, orders: createOrderGate({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: `${r.prefix}pesan:` }), now: () => clock.now }, allowedOrigins: [WEB] });
  await app.ready();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();

  const cookieFor = async (userId: string) => `__Host-bk_session=${(await createSession(t.app.db, userId)).token}`;

  return {
    t, app, clock, s, sent,
    /** A store with sample rows (see packages/db/test/fixtures), its owner signed in. */
    async store(slug: string) {
      const store = await createStoreWithData(t.owner.db, slug, market!.id);
      return { ...store, cookie: await cookieFor(store.owner.id) };
    },
    async member(storeId: string, role: 'karyawan' | 'pembeli', grants: Record<string, boolean> = {}) {
      const user = await createUser(t.owner.db, role === 'karyawan' ? 'Karyawan' : 'Langganan');
      await t.owner.db.insert(s.memberships).values({ userId: user.id, storeId, role, grants });
      return { user, cookie: await cookieFor(user.id) };
    },
    request(method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, cookie: string, payload?: object,
      headers: Record<string, string> = {}) {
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
