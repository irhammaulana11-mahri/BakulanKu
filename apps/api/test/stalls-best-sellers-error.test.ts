/** An unexpected failure while ranking one stall must answer 5xx, never leave the request waiting. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { contract } from '../src/routes/contract';
import { createHarness, type Harness } from './harness';

// Only the stall named in `failing.storeId` fails, so the sign-in and the listing of stalls still work.
const failing = vi.hoisted(() => ({ storeId: null as string | null }));
vi.mock('@bakulanku/db', async (importOriginal) => {
  const real = await importOriginal<typeof import('@bakulanku/db')>();
  return {
    ...real,
    withContext: ((db: never, context: { storeId?: string }, fn: never) => {
      if (failing.storeId !== null && context.storeId === failing.storeId) throw new Error('database unavailable');
      return real.withContext(db, context as never, fn);
    }) as typeof real.withContext,
  };
});

let h: Harness;
beforeAll(async () => { h = await createHarness({ routes: contract.map(({ rateLimit: _limit, ...route }) => route) }); }, 60_000);
afterAll(() => h?.close());

const HUNG = 'hung';
/** Answers with the status code, or `hung` when nothing is sent in time. */
const statusOf = (path: string, cookie: string) => Promise.race([
  h.request('GET', path, cookie).then((res) => res.statusCode),
  new Promise<string>((resolve) => setTimeout(() => resolve(HUNG), 4_000)),
]);

async function group() {
  const main = await h.store('err-1');
  await h.t.owner.db.update(h.s.subscriptions).set({ plan: 'juragan' }).where(eq(h.s.subscriptions.storeId, main.storeId));
  const [market] = await h.t.owner.db.select().from(h.s.markets);
  const res = await h.request('POST', `/v1/merchant/stores/${main.storeId}/stalls`, main.cookie, { name: 'Cabang Error', marketId: market!.id, goodsCategory: 'sembako' });
  return { main, branchId: res.json().storeId as string };
}

describe('best sellers of all stalls, when ranking breaks', () => {
  it('answers 500 for the report and for its file, and still refuses a backwards period with 400', async () => {
    const { main, branchId } = await group();
    const base = `/v1/merchant/stores/${main.storeId}/stalls/best-sellers`;
    try {
      failing.storeId = branchId;
      expect(await statusOf(`${base}?from=2026-12-01&to=2026-12-31`, main.cookie)).toBe(500);
      expect(await statusOf(`${base}/export?from=2026-12-01&to=2026-12-31`, main.cookie)).toBe(500);
    } finally { failing.storeId = null; }
    expect(await statusOf(`${base}?from=2026-12-31&to=2026-12-01`, main.cookie)).toBe(400);
    expect(await statusOf(`${base}?from=2026-12-01&to=2026-12-31`, main.cookie)).toBe(200);
  }, 30_000);
});
