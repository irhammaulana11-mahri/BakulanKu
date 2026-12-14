/**
 * A sign-up names a listed market or proposes one by name and city, never both and never neither; the market is made only
 * when an admin approves, once for the same name and city however it was typed, and in the same transaction as the store.
 */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../src/context';
import * as s from '../src/schema';
import { createUser } from './fixtures';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let adminId: string;
let listed: { id: string };
let seq = 0;

beforeAll(async () => {
  t = await createTestDatabase();
  listed = (await t.owner.db.insert(s.markets).values({ name: 'Pasar Wage', city: 'Purwokerto' }).returning())[0]!;
  adminId = (await createUser(t.owner.db, 'Admin', true)).id;
});
afterAll(async () => t?.drop());

const causeOf = (promise: Promise<unknown>) => promise.then(() => 'allowed', (error: { cause?: Error }) => error.cause?.message ?? String(error));
const base = () => ({
  name: 'Bu Yati', phone: `+62813400${String(++seq).padStart(5, '0')}`, storeName: `Sembako Bu Yati ${seq}`, goodsCategory: 'sembako' as const,
});
const sign = (market: { marketId?: string | null; proposedMarketName?: string | null; proposedMarketCity?: string | null }) =>
  t.owner.db.insert(s.merchantRegistrations).values({ ...base(), ...market, status: 'menunggu_verifikasi' }).returning();
const approve = (id: string, slug: string) =>
  withContext(t.app.db, { userId: adminId }, (tx) => tx.execute(sql`select setujui_pendaftaran(${id}, ${slug}) as toko_id`));
const marketsNamed = async (name: string) =>
  (await t.owner.db.select().from(s.markets)).filter((m) => m.name.trim().toLowerCase() === name.toLowerCase());

describe('the market of a sign-up', () => {
  it('accepts a listed market, or a proposal of a name and a city', async () => {
    expect(await sign({ marketId: listed.id })).toHaveLength(1);
    expect(await sign({ proposedMarketName: 'Pasar Legi', proposedMarketCity: 'Solo' })).toHaveLength(1);
  });

  it.each([
    ['neither', {}],
    ['both', { marketId: 'LISTED', proposedMarketName: 'Pasar Legi', proposedMarketCity: 'Solo' }],
    ['a listed market with a name', { marketId: 'LISTED', proposedMarketName: 'Pasar Legi' }],
    ['a name without a city', { proposedMarketName: 'Pasar Legi' }],
    ['a city without a name', { proposedMarketCity: 'Solo' }],
    ['a one-letter name', { proposedMarketName: 'P', proposedMarketCity: 'Solo' }],
    ['a name of only spaces', { proposedMarketName: '    ', proposedMarketCity: 'Solo' }],
    ['a name longer than 80 characters', { proposedMarketName: 'P'.repeat(81), proposedMarketCity: 'Solo' }],
    ['a one-letter city', { proposedMarketName: 'Pasar Legi', proposedMarketCity: 'S' }],
    ['a city longer than 80 characters', { proposedMarketName: 'Pasar Legi', proposedMarketCity: 'S'.repeat(81) }],
  ])('refuses %s', async (_label, market) => {
    const resolved = JSON.parse(JSON.stringify(market).replace('LISTED', listed.id)) as Parameters<typeof sign>[0];
    expect(await causeOf(sign(resolved))).toMatch(/violates check constraint|pendaftaran_pasar/i);
  });
});

describe('approving a sign-up that proposes a market', () => {
  it('makes the market once, whatever the case or spaces, and puts both stores in it', async () => {
    const [first] = await sign({ proposedMarketName: 'Pasar Klewer', proposedMarketCity: 'Surakarta' });
    const [second] = await sign({ proposedMarketName: '  PASAR klewer ', proposedMarketCity: 'surakarta ' });
    await approve(first!.id, 'klewer-satu');
    await approve(second!.id, 'klewer-dua');
    const made = await marketsNamed('Pasar Klewer');
    expect(made).toHaveLength(1);
    const stores = await t.owner.db.select().from(s.stores).where(sql`${s.stores.slug} in ('klewer-satu', 'klewer-dua')`);
    expect(stores.map((st) => st.marketId)).toEqual([made[0]!.id, made[0]!.id]);
  });

  it('uses a listed market that already has the name and city', async () => {
    const [row] = await sign({ proposedMarketName: 'pasar wage', proposedMarketCity: ' PURWOKERTO' });
    await approve(row!.id, 'wage-dari-usulan');
    expect(await marketsNamed('Pasar Wage')).toHaveLength(1);
    const [store] = await t.owner.db.select().from(s.stores).where(eq(s.stores.slug, 'wage-dari-usulan'));
    expect(store!.marketId).toBe(listed.id);
  });

  it('makes nothing when the store cannot be made, because it is all one transaction', async () => {
    const [row] = await sign({ proposedMarketName: 'Pasar Gede', proposedMarketCity: 'Surakarta' });
    await approve((await sign({ marketId: listed.id }))[0]!.id, 'link-terpakai');
    expect(await causeOf(approve(row!.id, 'link-terpakai'))).toMatch(/duplicate key|unique/i);
    expect(await marketsNamed('Pasar Gede')).toEqual([]);
  });
});
