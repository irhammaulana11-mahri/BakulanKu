/** Plan prices are shown to everyone (landing, help) but only an admin can set them; the public read shows nothing else. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { createSession } from '../src/session';
import { proveAdmin } from './proven-admin';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
let adminCookie = '';

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({ redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {} });
  app = await buildApp({ services: { db: t.app.db, otp }, allowedOrigins: [WEB] });
  await app.ready();
  const admin = await createUser(t.owner.db, 'Admin', true);
  adminCookie = await proveAdmin(t, `__Host-bk_session=${(await createSession(t.app.db, admin.id)).token}`);
});
afterAll(async () => { await app?.close(); await t?.drop(); await r.close(); });

const get = () => app.inject({ method: 'GET', url: '/v1/plan-prices', headers: { origin: WEB } });
const set = (items: object[]) => app.inject({
  method: 'PUT', url: '/v1/admin/platform/prices', headers: { origin: WEB, cookie: adminCookie },
  payload: { items, ticketNumber: 'TKT-1', reason: 'Harga baru' },
});

describe('public plan prices', () => {
  it('answers without a session, with the plan, cycle and amount of every priced plan and nothing else', async () => {
    const res = await get();
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json().items as Record<string, unknown>[];
    expect(items.length).toBe(4);
    for (const item of items) expect(Object.keys(item).sort()).toEqual(['amount', 'cycle', 'plan']);
    expect(items.find((i) => i.plan === 'pedagang' && i.cycle === 'bulanan')).toMatchObject({ amount: 29000 });
    expect(items.every((i) => i.plan !== 'pemula')).toBe(true);
  });

  it('follows what the admin sets: a new price, free (0), and not set (null)', async () => {
    const res = await set([{ plan: 'pedagang', cycle: 'bulanan', amount: 35000 }, { plan: 'juragan', cycle: 'bulanan', amount: 0 }, { plan: 'pedagang', cycle: 'tahunan', amount: null }]);
    expect(res.statusCode, res.body).toBe(200);
    const items = (await get()).json().items as { plan: string; cycle: string; amount: number | null }[];
    const price = (plan: string, cycle: string) => items.find((i) => i.plan === plan && i.cycle === cycle)?.amount;
    expect(price('pedagang', 'bulanan')).toBe(35000);
    expect(price('juragan', 'bulanan')).toBe(0);
    expect(price('pedagang', 'tahunan')).toBeNull();
  });

  it('does not open the table itself: the editor and the time stay with the admin screen', async () => {
    const res = await get();
    expect(res.body).not.toMatch(/updatedAt|updatedBy|diubah/);
  });
});
