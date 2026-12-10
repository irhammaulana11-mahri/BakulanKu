/** Feature 5: the daily bon reminder, run as the worker login against a real database. */
import type { WhatsAppSender } from '@bakulanku/wa';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { bonReminderText, scheduledTasks } from '../src/jobs/scheduled';

let t: TestDatabase;
let A: Awaited<ReturnType<typeof createStoreWithData>>;
let n = 0;

const run = async (at: string, sender: WhatsAppSender) => {
  const lines: string[] = [];
  const task = scheduledTasks(t.worker.db, { sender, webUrl: 'https://bakulanku.example', now: () => new Date(at) }, (l) => lines.push(l)).ingatkan_bon!;
  await task.run();
  return lines;
};
const recorder = (fail = false) => {
  const sent: { to: string; text: string; idempotencyKey?: string }[] = [];
  const sender = { provider: 'outbox', sendText: async (m: (typeof sent)[number]) => { if (fail) throw new Error(`boom ${m.to}`); sent.push(m); return { messageId: 'x' }; } } as unknown as WhatsAppSender;
  return { sent, sender };
};
const customer = async (values: Partial<typeof s.customers.$inferInsert> = {}) => (await t.owner.db.insert(s.customers).values({
  storeId: A.storeId, name: `Pelanggan ${++n}`, phone: `+62819${String(10_000_000 + n)}`, ...values,
}).returning())[0]!;
const debt = (customerId: string, amount: number, at: string) => t.owner.db.insert(s.receivables).values({
  storeId: A.storeId, customerId, kind: 'utang', amount, recordedBy: A.owner.id, createdAt: new Date(at),
});
type Sent = { to: string; text: string; idempotencyKey?: string };
const sentTo = (sent: Sent[], c: { phone: string | null }) => sent.filter((m) => m.to === c.phone);

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  A = await createStoreWithData(t.owner.db, 'toko-bon', market.id);
});
afterAll(async () => t?.drop());

describe('the reminder text', () => {
  const row = { urutan: 1, nama_pelanggan: 'Bu Rina', nama_toko: 'Sayur Bu Sri', saldo: '45000' };
  it('names the customer, the store and the amount, and says "Anda"', () => {
    const text = bonReminderText(row);
    expect(text).toContain('Bu Rina');
    expect(text).toContain('Sayur Bu Sri');
    expect(text).toContain('Rp45.000');
    expect(text).toContain('Anda');
    expect(text).not.toMatch(/kamu/i);
  });
  it('says the third is the last', () => {
    expect(bonReminderText({ ...row, urutan: 3 })).toContain('pengingat terakhir');
    expect(bonReminderText(row)).not.toContain('pengingat terakhir');
  });
});

describe('which number the reminder leaves from', () => {
  it('uses the store\'s own session when it has a working one, and the platform\'s otherwise', async () => {
    const c = await customer();
    await debt(c.id, 12_000, '2028-01-01T03:00:00Z');
    const own = recorder();
    const platform = recorder();
    const opened: { storeId: string; connectedOnly?: boolean }[] = [];
    const stores = { open: async (storeId: string, options?: { connectedOnly?: boolean }) => {
      opened.push({ storeId, ...options });
      return storeId === A.storeId ? { sender: own.sender, status: 'terhubung', markFailed: async () => {}, markConnected: async () => {} } : undefined;
    } } as unknown as import('../src/store-sender').StoreSenders;
    const task = scheduledTasks(t.worker.db, { sender: platform.sender, stores, webUrl: 'x', now: () => new Date('2028-01-05T03:00:00Z') }, () => {}).ingatkan_bon!;
    await task.run();
    expect(sentTo(own.sent, c)).toHaveLength(1);
    expect(sentTo(platform.sent, c)).toHaveLength(0);
    expect(opened.every((o) => o.connectedOnly === true)).toBe(true);
  });
});

describe('the daily bon reminder', () => {
  it('runs every morning at 10:00', () => {
    expect(scheduledTasks(t.worker.db, { sender: recorder().sender, webUrl: 'x' }).ingatkan_bon!.pattern).toBe('0 10 * * *');
  });

  it('sends the first reminder 3 days after the bon, once, with a fixed key, and not again the same day', async () => {
    const c = await customer();
    await debt(c.id, 30_000, '2027-08-01T03:00:00Z');
    const { sent, sender } = recorder();
    await run('2027-08-03T03:00:00Z', sender);
    expect(sentTo(sent, c)).toHaveLength(0);
    const lines = await run('2027-08-04T03:00:00Z', sender);
    const mine = sentTo(sent, c);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.text).toContain('Rp30.000');
    expect(mine[0]!.idempotencyKey).toMatch(/^bon-.*-1$/);
    expect(lines.join()).not.toContain(c.phone!);
    await run('2027-08-04T05:00:00Z', sender);
    expect(sentTo(sent, c)).toHaveLength(1);
  });

  it('sends at most three, 3 days apart, then stops', async () => {
    const c = await customer();
    await debt(c.id, 10_000, '2027-09-01T03:00:00Z');
    const { sent, sender } = recorder();
    for (const day of ['04', '05', '07', '08', '10', '11', '20']) await run(`2027-09-${day}T03:00:00Z`, sender);
    expect(sentTo(sent, c).map((m) => m.idempotencyKey!.slice(-1))).toEqual(['1', '2', '3']);
  });

  it('stops when paid, and a failed try still uses up its slot', async () => {
    const paid = await customer();
    await debt(paid.id, 5_000, '2027-10-01T03:00:00Z');
    await t.owner.db.insert(s.receivables).values({ storeId: A.storeId, customerId: paid.id, kind: 'bayar', amount: 5_000, recordedBy: A.owner.id, createdAt: new Date('2027-10-02T03:00:00Z') });
    const failing = await customer();
    await debt(failing.id, 7_000, '2027-10-01T03:00:00Z');
    const broken = recorder(true);
    const lines = await run('2027-10-05T03:00:00Z', broken.sender);
    expect(lines[0]).toMatch(/^Pengingat bon: 0 terkirim, \d+ gagal/);
    expect(lines.join()).not.toContain(failing.phone!);
    const ok = recorder();
    await run('2027-10-05T05:00:00Z', ok.sender);
    expect(sentTo(ok.sent, failing)).toHaveLength(0);
    await run('2027-10-08T03:00:00Z', ok.sender);
    expect(sentTo(ok.sent, failing)).toHaveLength(1);
    expect(sentTo(ok.sent, paid)).toHaveLength(0);
  });

  it('leaves out customers with reminders off, without a number, or switched off', async () => {
    const skipped = [await customer({ remindersOn: false }), await customer({ phone: null }), await customer({ isActive: false })];
    for (const c of skipped) await debt(c.id, 1_000, '2027-11-01T03:00:00Z');
    const { sent, sender } = recorder();
    await run('2027-11-10T03:00:00Z', sender);
    for (const c of skipped) expect(sentTo(sent, c)).toHaveLength(0);
  });
});
