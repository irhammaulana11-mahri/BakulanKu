/** T28 (O-4): data that has done its job is removed (UU PDP); nothing else, and nothing sooner. */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../src/schema';
import { createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let marketId: string;
let userId: string;

beforeAll(async () => {
  t = await createTestDatabase();
  marketId = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!.id;
  userId = (await createUser(t.owner.db, 'Orang')).id;
});
afterAll(async () => t?.drop());

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
const session = (tokenHash: string, expiresAt: Date, revokedAt: Date | null = null) =>
  ({ userId, tokenHash, expiresAt, revokedAt, policy: 'pembeli' as const });
const registration = (name: string, status: 'menunggu_otp' | 'menunggu_verifikasi' | 'ditolak', age: number) => ({
  name, phone: `+62813${String(Math.floor(age * 1000) + name.length).padStart(8, '0')}`, storeName: name, marketId,
  goodsCategory: 'sayur_buah' as const, status, createdAt: daysAgo(age),
});
const clean = async () => (await t.app.db.execute(sql`select bersihkan_data_kedaluwarsa() as hasil`)).rows[0]!.hasil;

describe('cleaning up', () => {
  it('removes sessions dead for 30 days and sign-ups that never entered the code for 7', async () => {
    await t.owner.db.insert(s.sessions).values([
      session('mati-lama', daysAgo(31)), session('dicabut-lama', daysAgo(-5), daysAgo(31)),
      session('mati-baru', daysAgo(29)), session('dicabut-baru', daysAgo(-5), daysAgo(1)), session('hidup', daysAgo(-30)),
    ]);
    await t.owner.db.insert(s.merchantRegistrations).values([
      registration('Terlantar', 'menunggu_otp', 8), registration('Baru', 'menunggu_otp', 6),
      registration('Antre', 'menunggu_verifikasi', 90), registration('Ditolak', 'ditolak', 91),
    ]);

    expect(await clean()).toEqual({ sesi: 2, pendaftaran: 1 });

    const sessions = await t.owner.db.select().from(s.sessions);
    expect(sessions.map((row) => row.tokenHash).sort()).toEqual(['dicabut-baru', 'hidup', 'mati-baru']);
    const registrations = await t.owner.db.select().from(s.merchantRegistrations);
    expect(registrations.map((row) => row.name).sort()).toEqual(['Antre', 'Baru', 'Ditolak']);
    expect(await clean()).toEqual({ sesi: 0, pendaftaran: 0 });
  });

  it('is the only way the application can delete these', async () => {
    await expect(t.app.db.execute(sql`delete from sesi`)).rejects.toThrow();
    await expect(t.app.db.execute(sql`delete from pendaftaran_pedagang`)).rejects.toThrow();
  });
});
