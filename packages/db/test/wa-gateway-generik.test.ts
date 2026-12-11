/**
 * Migration 0027: a gateway other than Wazap, for the platform and for a store's own session. A store row keeps the gateway and its
 * non-secret settings in `konfigurasi` (only the two known keys, never a key), changing either starts the session untested again,
 * and the worker's function hands out the gateway with the sealed key.
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let storeA: string;
let ownerA: string;
let adminId: string;

type Tx = Parameters<Parameters<typeof withContext>[2]>[0];
const asOwner = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: ownerA, storeId: storeA }, work);
const asAdmin = <T>(work: (tx: Tx) => Promise<T>) => withContext(t.app.db, { userId: adminId }, work);
const causeOf = (promise: Promise<unknown>) =>
  promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
const SEALED = Buffer.from('sealed-bytes-not-a-real-key');
const stored = async () => (await t.owner.db.select().from(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA)))[0];
const clear = () => t.owner.db.delete(s.storeWaSettings).where(eq(s.storeWaSettings.storeId, storeA));
const STAR = (extra: Partial<typeof s.storeWaSettings.$inferInsert> = {}) =>
  ({ storeId: storeA, provider: 'starsender', sealedKey: SEALED, keyVersion: 1, updatedBy: ownerA, ...extra });

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  const a = await createStoreWithData(t.owner.db, 'toko-a', market.id);
  storeA = a.storeId; ownerA = a.owner.id;
  adminId = (await createUser(t.owner.db, 'Admin', true)).id;
});
afterAll(async () => t?.drop());

describe('a store session on another gateway', () => {
  it('lets the owner keep a StarSender session without a session id, and it starts untested', async () => {
    await asOwner((tx) => tx.insert(s.storeWaSettings).values(STAR({ config: { baseUrl: 'https://api.starsender.online/api', timeoutMs: 15000 }, status: 'terhubung' })));
    expect(await stored()).toMatchObject({
      provider: 'starsender', sessionId: null, status: 'belum_diuji', testedAt: null,
      config: { baseUrl: 'https://api.starsender.online/api', timeoutMs: 15000 },
    });
  });

  it('treats a row that predates the choice as Wazap with empty settings', async () => {
    await clear();
    await t.owner.db.insert(s.storeWaSettings).values({ storeId: storeA, sessionId: 'lapak-1', sealedKey: SEALED, keyVersion: 1 });
    expect(await stored()).toMatchObject({ provider: 'wazap', sessionId: 'lapak-1', config: {} });
  });

  it('refuses Wazap without a session id, and a gateway that is not on the list', async () => {
    await clear();
    expect(await causeOf(t.owner.db.insert(s.storeWaSettings).values({ storeId: storeA, provider: 'wazap', sealedKey: SEALED, keyVersion: 1 })))
      .toMatch(/pengaturan_wa_toko_sesi_wazap/);
    expect(await causeOf(t.owner.db.insert(s.storeWaSettings).values(STAR({ provider: 'telegram' })))).toMatch(/pengaturan_wa_toko_penyedia/);
  });

  it('keeps Fonnte without a session id, and refuses WatZap without its number key', async () => {
    await clear();
    await asOwner((tx) => tx.insert(s.storeWaSettings).values(STAR({ provider: 'fonnte' })));
    expect(await stored()).toMatchObject({ provider: 'fonnte', sessionId: null });
    await clear();
    expect(await causeOf(t.owner.db.insert(s.storeWaSettings).values(STAR({ provider: 'watzap' })))).toMatch(/pengaturan_wa_toko_sesi_wazap/);
    await t.owner.db.insert(s.storeWaSettings).values(STAR({ provider: 'watzap', sessionId: 'NUMBERKEY1' }));
    expect(await stored()).toMatchObject({ provider: 'watzap', sessionId: 'NUMBERKEY1' });
  });

  it.each([
    ['a key that rides along', { apiKey: 'rahasia' }],
    ['a token', { token: 'rahasia' }],
    ['a nested object', { baseUrl: 'https://api.contoh.id/api', extra: { a: 1 } }],
    ['a plain http address', { baseUrl: 'http://api.contoh.id/api' }],
    ['an address with spaces', { baseUrl: 'https://api.contoh.id/a b' }],
    ['an address that is not a string', { baseUrl: 5 }],
    ['a time limit that is a string', { timeoutMs: '15000' }],
    ['a time limit that is too short', { timeoutMs: 999 }],
    ['a time limit that is too long', { timeoutMs: 100000 }],
  ])('refuses settings with %s', async (_name, config) => {
    await clear();
    expect(await causeOf(t.owner.db.insert(s.storeWaSettings).values(STAR({ config: config as never })))).toMatch(/pengaturan_wa_toko_konfigurasi/);
  });

  it('refuses settings that are not an object', async () => {
    await clear();
    expect(await causeOf(t.owner.db.insert(s.storeWaSettings).values(STAR({ config: [] as never })))).toMatch(/pengaturan_wa_toko_konfigurasi/);
  });
});

describe('changing the gateway or its settings', () => {
  const mark = (status: string, at: Date) => t.worker.pool.query('select wa_toko_tandai($1, $2, $3) as ok', [storeA, status, at]).then((r) => r.rows[0].ok as boolean);

  async function testedStarSender() {
    await clear();
    await asOwner((tx) => tx.insert(s.storeWaSettings).values(STAR({ config: { baseUrl: 'https://api.starsender.online/api' } })));
    const row = (await stored())!;
    expect(await mark('terhubung', row.updatedAt)).toBe(true);
    expect((await stored())!.status).toBe('terhubung');
  }

  it('starts over when the address changes', async () => {
    await testedStarSender();
    await asOwner((tx) => tx.update(s.storeWaSettings).set({ config: { baseUrl: 'https://api.lain.example.id/api' }, updatedAt: new Date() }).where(eq(s.storeWaSettings.storeId, storeA)));
    expect(await stored()).toMatchObject({ status: 'belum_diuji', testedAt: null });
  });

  it('starts over when the time limit changes', async () => {
    await testedStarSender();
    await asOwner((tx) => tx.update(s.storeWaSettings).set({ config: { baseUrl: 'https://api.starsender.online/api', timeoutMs: 20000 }, updatedAt: new Date() }).where(eq(s.storeWaSettings.storeId, storeA)));
    expect((await stored())!.status).toBe('belum_diuji');
  });

  it('starts over when the gateway itself changes', async () => {
    await testedStarSender();
    await asOwner((tx) => tx.update(s.storeWaSettings).set({ provider: 'wazap', sessionId: 'lapak-1', updatedAt: new Date() }).where(eq(s.storeWaSettings.storeId, storeA)));
    expect((await stored())!.status).toBe('belum_diuji');
  });

  it('keeps the result when nothing about the gateway changed', async () => {
    await testedStarSender();
    await t.owner.db.update(s.storeWaSettings).set({ updatedBy: ownerA }).where(eq(s.storeWaSettings.storeId, storeA));
    expect((await stored())!.status).toBe('terhubung');
  });

  it('drops a test result that was read before a change, whoever made the change', async () => {
    await testedStarSender();
    const before = (await stored())!.updatedAt;
    await t.owner.db.update(s.storeWaSettings).set({ config: { timeoutMs: 30000 } }).where(eq(s.storeWaSettings.storeId, storeA));
    expect(await mark('terhubung', before)).toBe(false);
    expect((await stored())!.status).toBe('belum_diuji');
  });
});

describe('what the worker and the API role may see', () => {
  it('gives the worker the gateway, its settings and the sealed key', async () => {
    await clear();
    await asOwner((tx) => tx.insert(s.storeWaSettings).values(STAR({ config: { baseUrl: 'https://api.starsender.online/api' } })));
    const r = await t.worker.pool.query('select * from wa_toko_untuk_kirim($1)', [storeA]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({
      penyedia: 'starsender', konfigurasi: { baseUrl: 'https://api.starsender.online/api' }, session_id: null, versi_kunci: 1, status: 'belum_diuji',
    });
    expect(Buffer.from(r.rows[0].kunci_tersegel).equals(SEALED)).toBe(true);
  });

  it('still refuses that function to the API role, and never lets it read the sealed key', async () => {
    await expect(t.app.pool.query('select * from wa_toko_untuk_kirim($1)', [storeA])).rejects.toThrow(/permission denied for function/);
    expect(await causeOf(asOwner((tx) => tx.select({ k: s.storeWaSettings.sealedKey }).from(s.storeWaSettings)))).toMatch(/permission denied/);
  });

  it('lets the owner read the gateway and settings', async () => {
    const [row] = await asOwner((tx) => tx.select({ provider: s.storeWaSettings.provider, config: s.storeWaSettings.config }).from(s.storeWaSettings));
    expect(row).toMatchObject({ provider: 'starsender' });
  });
});

describe('the platform list', () => {
  const KEYED = { sealedKey: SEALED, keyVersion: 1 };

  it('stores StarSender, and switches it on only when tested', async () => {
    await asAdmin((tx) => tx.insert(s.waGateways).values({ provider: 'starsender', baseUrl: 'https://api.starsender.online/api', ...KEYED, updatedBy: adminId }));
    expect(await causeOf(asAdmin((tx) => tx.update(s.waGateways).set({ active: true }).where(eq(s.waGateways.provider, 'starsender'))))).toMatch(/gateway belum lolos uji/);
    const row = (await t.owner.db.select().from(s.waGateways).where(eq(s.waGateways.provider, 'starsender')))[0]!;
    expect((await t.worker.pool.query('select gateway_wa_tandai($1, $2, $3) as ok', ['starsender', 'terhubung', row.updatedAt])).rows[0].ok).toBe(true);
    await asAdmin((tx) => tx.update(s.waGateways).set({ active: true }).where(eq(s.waGateways.provider, 'starsender')));
    expect((await t.worker.pool.query('select * from gateway_wa_untuk_kirim()')).rows[0]).toMatchObject({ penyedia: 'starsender', status: 'terhubung' });
  });

  it('refuses an active StarSender without a key or an address even when the trigger is off, so the check is a second line', async () => {
    await t.owner.db.delete(s.waGateways).where(eq(s.waGateways.provider, 'starsender'));
    // The trigger would switch a new gateway off before the check looks at it; a superuser can turn triggers off for one transaction.
    const insert = async (columns: string, values: unknown[]) => {
      const client = await t.owner.pool.connect();
      try {
        await client.query('begin');
        await client.query('set local session_replication_role = replica');
        await client.query(`insert into gateway_wa (penyedia, aktif, ${columns}) values ('starsender', true, ${values.map((_, i) => `$${i + 1}`).join(', ')})`, values);
        await client.query('rollback');
        return 'allowed';
      } catch (error) {
        await client.query('rollback');
        return (error as Error).message;
      } finally {
        client.release();
      }
    };
    expect(await insert('alamat', ['https://api.starsender.online/api'])).toMatch(/gateway_wa_aktif_lengkap/);
    expect(await insert('kunci_tersegel, versi_kunci', [SEALED, 1])).toMatch(/gateway_wa_aktif_lengkap/);
    expect(await insert('alamat, kunci_tersegel, versi_kunci', ['https://api.starsender.online/api', SEALED, 1])).toBe('allowed');
  });

  it('stores Fonnte and WatZap; WatZap, like Wazap, needs its number key to be switched on', async () => {
    await t.owner.db.delete(s.waGateways);
    await asAdmin((tx) => tx.insert(s.waGateways).values({ provider: 'fonnte', baseUrl: 'https://api.fonnte.com', ...KEYED, updatedBy: adminId }));
    await asAdmin((tx) => tx.insert(s.waGateways).values({ provider: 'watzap', baseUrl: 'https://api.watzap.id/v1', sessionId: 'NUMBERKEY1', ...KEYED, updatedBy: adminId }));
    const insert = async (values: string) => {
      const client = await t.owner.pool.connect();
      try {
        await client.query('begin');
        await client.query('set local session_replication_role = replica');
        await client.query('delete from gateway_wa where penyedia = $1', ['watzap']);
        await client.query(`insert into gateway_wa (penyedia, aktif, alamat, kunci_tersegel, versi_kunci${values ? ', session_id' : ''}) values ('watzap', true, 'https://api.watzap.id/v1', $1, 1${values ? ", 'NUMBERKEY1'" : ''})`, [SEALED]);
        await client.query('rollback');
        return 'allowed';
      } catch (error) {
        await client.query('rollback');
        return (error as Error).message;
      } finally {
        client.release();
      }
    };
    expect(await insert('')).toMatch(/gateway_wa_aktif_lengkap/);
    expect(await insert('with')).toBe('allowed');
  });

  it('still refuses a gateway that is not on the list', async () => {
    expect(await causeOf(t.owner.db.insert(s.waGateways).values({ provider: 'telegram' }))).toMatch(/gateway_wa_penyedia/);
  });
});
