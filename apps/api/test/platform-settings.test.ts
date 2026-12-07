/** T31: the support WhatsApp number. Anyone may read it; only a platform admin may set it. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData, createUser } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { buildApp } from '../src/app';
import { createOtpService } from '../src/otp';
import { createSession } from '../src/session';
import { proveAdmin } from './proven-admin';
import { createTestRedis } from './redis';

const WEB = 'https://bakulanku.test';
const PUBLIC = '/v1/support-contact';
const ADMIN = '/v1/admin/settings';
let t: TestDatabase;
const r = createTestRedis();
let app: Awaited<ReturnType<typeof buildApp>>;
const cookies: Record<string, string> = {};

const cookieFor = async (userId: string) => `__Host-bk_session=${(await createSession(t.app.db, userId)).token}`;

beforeAll(async () => {
  t = await createTestDatabase();
  const otp = createOtpService({
    redis: r.redis, secret: 'test-secret-that-is-long-enough-123456', keyPrefix: r.prefix, deliver: async () => {},
  });
  app = await buildApp({ services: { db: t.app.db, otp }, allowedOrigins: [WEB] });
  await app.ready();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  const store = await createStoreWithData(t.owner.db, 'lapak', market!.id);
  const staff = await createUser(t.owner.db, 'Karyawan');
  await t.owner.db.insert(s.memberships).values({ userId: staff.id, storeId: store.storeId, role: 'karyawan' });
  cookies.admin = await proveAdmin(t, await cookieFor((await createUser(t.owner.db, 'Admin', true)).id));
  cookies.owner = await cookieFor(store.owner.id);
  cookies.staff = await cookieFor(staff.id);
});
afterAll(async () => {
  await app?.close();
  await t?.drop();
  await r.close();
});

const read = async () => (await app.inject(PUBLIC)).json();
const save = (supportPhone: unknown, cookie = cookies.admin, origin = WEB) => app.inject({
  method: 'PUT', url: ADMIN, headers: { origin, ...(cookie && { cookie }) }, payload: { supportPhone },
});

describe('support WhatsApp number', () => {
  it('is empty until an admin fills it', async () => {
    expect(await read()).toEqual({ phone: null });
  });

  it('is saved in +62 form and then readable by anyone, without other details', async () => {
    const response = await save('0812-3456 7890');
    expect(response.statusCode).toBe(200);
    expect(response.json().supportPhone).toBe('+6281234567890');
    expect(await read()).toEqual({ phone: '+6281234567890' });
    const shown = await app.inject({ url: ADMIN, headers: { cookie: cookies.admin! } });
    expect(shown.json()).toEqual({ supportPhone: '+6281234567890', updatedAt: response.json().updatedAt });
  });

  it('keeps the old number when the new one is not a mobile number', async () => {
    expect((await save('021 555 1234')).statusCode).toBe(400);
    expect(await read()).toEqual({ phone: '+6281234567890' });
  });

  it('cannot be read or set in the admin menu by anyone else', async () => {
    for (const [cookie, status] of [['', 401], [cookies.owner!, 403], [cookies.staff!, 403]] as const) {
      expect((await save('081111111111', cookie)).statusCode).toBe(status);
      expect((await app.inject({ url: ADMIN, headers: cookie ? { cookie } : {} })).statusCode).toBe(status);
    }
    expect(await read()).toEqual({ phone: '+6281234567890' });
  });

  it('refuses a change sent from another site', async () => {
    expect((await save('081111111111', cookies.admin, 'https://evil.test')).statusCode).toBe(403);
  });

  it('can be removed', async () => {
    expect((await save(null)).statusCode).toBe(200);
    expect(await read()).toEqual({ phone: null });
  });
});
