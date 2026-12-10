/**
 * Platform WhatsApp gateways: only a platform admin reads or writes them, the sealed key never leaves except to the worker's
 * functions, a changed gateway starts untested and off, only a tested gateway can be switched on, and every change is audited
 * without the key.
 */
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createStoreWithData, createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let adminId: string;
let ownerId: string;

const KEY = Buffer.from('sealed-bytes');
const WAZAP = { provider: 'wazap', baseUrl: 'https://api-wazap.bolinggo.org/api/v1', sessionId: 'sesi-1', sealedKey: KEY, keyVersion: 1 };

beforeAll(async () => {
  t = await createTestDatabase();
  const [market] = await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning();
  adminId = (await createUser(t.owner.db, 'Admin', true)).id;
  ownerId = (await createStoreWithData(t.owner.db, 'toko-a', market!.id)).owner.id;
});
afterAll(async () => t?.drop());

const asAdmin = <T>(fn: (tx: Parameters<Parameters<typeof withContext>[2]>[0]) => Promise<T>) => withContext(t.app.db, { userId: adminId }, fn);
const causeOf = (promise: Promise<unknown>) => promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
const rowOf = async (provider: string) => (await t.owner.db.select().from(s.waGateways).where(eq(s.waGateways.provider, provider)))[0]!;
const mark = (provider: string, status: string, at: Date) =>
  t.worker.pool.query('select gateway_wa_tandai($1, $2, $3) as ok', [provider, status, at]).then((r) => r.rows[0].ok as boolean);
const switchOn = (provider: string, active: boolean) =>
  asAdmin((tx) => tx.update(s.waGateways).set({ active, updatedBy: adminId, updatedAt: new Date() }).where(eq(s.waGateways.provider, provider)).returning({ p: s.waGateways.provider }));

describe('gateway_wa access', () => {
  it('is invisible and unwritable for a visitor and for a store owner', async () => {
    await asAdmin((tx) => tx.insert(s.waGateways).values({ ...WAZAP, updatedBy: adminId }));
    for (const context of [{}, { userId: ownerId }]) {
      expect(await withContext(t.app.db, context, (tx) => tx.select({ p: s.waGateways.provider }).from(s.waGateways))).toHaveLength(0);
      const insert = withContext(t.app.db, context, (tx) => tx.insert(s.waGateways).values({ provider: 'outbox' }));
      expect(await causeOf(insert)).toMatch(/row-level security|permission denied/);
      const update = await withContext(t.app.db, context, (tx) => tx.update(s.waGateways).set({ sessionId: 'x' }).returning({ p: s.waGateways.provider }));
      expect(update).toHaveLength(0);
    }
  });

  it('never lets the API role read the sealed key, set the status, or remove a row', async () => {
    expect(await causeOf(asAdmin((tx) => tx.execute(sql`select kunci_tersegel from gateway_wa`)))).toMatch(/permission denied/);
    expect(await causeOf(asAdmin((tx) => tx.execute(sql`update gateway_wa set status = 'terhubung'`)))).toMatch(/permission denied/);
    expect(await causeOf(asAdmin((tx) => tx.execute(sql`delete from gateway_wa`)))).toMatch(/permission denied/);
    const [row] = await asAdmin((tx) => tx.select({ keyVersion: s.waGateways.keyVersion, status: s.waGateways.status }).from(s.waGateways));
    expect(row).toEqual({ keyVersion: 1, status: 'belum_diuji' });
  });

  it('refuses a malformed address, session, timeout, provider, or a key without a version', async () => {
    const bad = (values: Record<string, unknown>) => causeOf(t.owner.db.insert(s.waGateways).values({ provider: 'wazap', ...values } as never));
    expect(await bad({ provider: 'telegram' })).toMatch(/gateway_wa_penyedia/);
    expect(await bad({ baseUrl: 'ftp://x.test' })).toMatch(/gateway_wa_alamat/);
    expect(await bad({ baseUrl: 'https://a b.test' })).toMatch(/gateway_wa_alamat/);
    expect(await bad({ sessionId: 'sesi lain!' })).toMatch(/gateway_wa_sesi/);
    expect(await bad({ timeoutMs: 100 })).toMatch(/gateway_wa_batas_waktu/);
    expect(await bad({ sealedKey: KEY })).toMatch(/gateway_wa_kunci_lengkap/);
  });
});

describe('activation', () => {
  it('starts untested and off, and cannot be switched on before a test passes', async () => {
    const row = await rowOf('wazap');
    expect(row).toMatchObject({ active: false, status: 'belum_diuji', testedAt: null });
    expect(await causeOf(switchOn('wazap', true))).toMatch(/belum lolos uji/);
  });

  it('is recorded by the worker only, and only if the settings are unchanged since the worker read them', async () => {
    const row = await rowOf('wazap');
    expect(await mark('wazap', 'terhubung', new Date(row.updatedAt.getTime() - 5000))).toBe(false);
    expect(await mark('wazap', 'terhubung', row.updatedAt)).toBe(true);
    expect(await rowOf('wazap')).toMatchObject({ status: 'terhubung', active: false });
    await expect(t.worker.pool.query("select gateway_wa_tandai('wazap', 'belum_diuji', now())")).rejects.toThrow(/status tidak dikenal/);
    expect(await causeOf(asAdmin((tx) => tx.execute(sql`select gateway_wa_tandai('wazap', 'terhubung', now())`)))).toMatch(/permission denied/);
  });

  it('switches on after a pass, allows one active gateway, and switches off when a later test fails', async () => {
    expect(await switchOn('wazap', true)).toHaveLength(1);
    const outbox = asAdmin((tx) => tx.insert(s.waGateways).values({ provider: 'outbox', active: true, updatedBy: adminId }));
    expect(await causeOf(outbox)).toMatch(/gateway_wa_satu_aktif/);
    const row = await rowOf('wazap');
    expect(await mark('wazap', 'gagal', row.updatedAt)).toBe(true);
    expect(await rowOf('wazap')).toMatchObject({ active: false, status: 'gagal' });
  });

  it('goes back to untested and off when the address, session, timeout or key changes', async () => {
    let row = await rowOf('wazap');
    await mark('wazap', 'terhubung', row.updatedAt);
    await switchOn('wazap', true);
    for (const change of [{ baseUrl: 'https://lain.test/api' }, { sessionId: 'sesi-2' }, { timeoutMs: 20000 }, { sealedKey: Buffer.from('baru'), keyVersion: 2 }]) {
      row = await rowOf('wazap');
      await mark('wazap', 'terhubung', row.updatedAt);
      await switchOn('wazap', true);
      expect(await rowOf('wazap')).toMatchObject({ active: true });
      await asAdmin((tx) => tx.update(s.waGateways).set({ ...change, updatedBy: adminId, updatedAt: new Date() }).where(eq(s.waGateways.provider, 'wazap')));
      expect(await rowOf('wazap')).toMatchObject({ active: false, status: 'belum_diuji', testedAt: null });
    }
  });

  it('keeps a gateway without address, session or key from being switched on', async () => {
    await asAdmin((tx) => tx.insert(s.waGateways).values({ provider: 'cloud_api', updatedBy: adminId }));
    await t.owner.db.execute(sql`update gateway_wa set status = 'terhubung' where penyedia = 'cloud_api'`);
    expect(await causeOf(switchOn('cloud_api', true))).toMatch(/gateway_wa_aktif_lengkap/);
  });

  it('lets outbox be switched on without a test (it has nothing to test)', async () => {
    await asAdmin((tx) => tx.insert(s.waGateways).values({ provider: 'outbox', updatedBy: adminId }));
    expect(await switchOn('outbox', true)).toHaveLength(1);
    expect(await rowOf('outbox')).toMatchObject({ active: true, status: 'terhubung' });
  });
});

describe('the worker functions', () => {
  it('hand the sealed key of the active gateway, or of a named one, to the worker login only', async () => {
    const active = await t.worker.pool.query('select * from gateway_wa_untuk_kirim()');
    expect(active.rows.map((r) => r.penyedia)).toEqual(['outbox']);
    const wazap = await t.worker.pool.query("select * from gateway_wa_untuk_kirim('wazap')");
    expect(wazap.rows[0]).toMatchObject({ penyedia: 'wazap', versi_kunci: 2, session_id: 'sesi-2' });
    expect(Buffer.isBuffer(wazap.rows[0].kunci_tersegel)).toBe(true);
    expect(await causeOf(asAdmin((tx) => tx.execute(sql`select * from gateway_wa_untuk_kirim()`)))).toMatch(/permission denied/);
    await expect(t.worker.pool.query('select kunci_tersegel from gateway_wa')).rejects.toThrow(/permission denied/);
  });
});

describe('the audit trail', () => {
  it('records each change and each test result without ever holding the key', async () => {
    const rows = await t.owner.db.select().from(s.auditLogs).where(and(eq(s.auditLogs.objectType, 'gateway_wa')));
    const actions = new Set(rows.map((r) => r.action));
    expect(actions).toEqual(new Set(['platform.gateway_wa_diubah', 'platform.gateway_wa_diuji']));
    const first = rows.find((r) => r.action === 'platform.gateway_wa_diubah' && (r.detail as { pertama_kali: boolean }).pertama_kali)!;
    expect(first).toMatchObject({ actorUserId: adminId, actorRole: 'admin_platform', category: 'pengaturan', objectId: 'wazap' });
    expect(rows.some((r) => r.actorRole === 'sistem' && r.action === 'platform.gateway_wa_diuji')).toBe(true);
    const everything = JSON.stringify(rows);
    expect(everything).not.toContain('sealed-bytes');
    expect(everything).not.toContain(KEY.toString('base64'));
    expect(everything).not.toMatch(/kunci_tersegel"\s*:/);
  });
});
