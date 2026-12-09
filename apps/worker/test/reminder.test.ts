/** W-07d 3b-4: the daily reminder for overdue invoices, run as the worker login against a real database. */
import type { WhatsAppSender } from '@bakulanku/wa';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../../packages/db/src/schema';
import { createStoreWithData } from '../../../packages/db/test/fixtures';
import { createTestDatabase, type TestDatabase } from '../../../packages/db/test/setup';
import { reminderText, scheduledTasks } from '../src/jobs/scheduled';

let t: TestDatabase;
let storeId: string;
let ownerPhone: string;
let seq = 0;

const WEB = 'https://bakulanku.example';
const run = async (date: string, sender: WhatsAppSender) => {
  const lines: string[] = [];
  const task = scheduledTasks(t.worker.db, { sender, webUrl: WEB, now: () => new Date(`${date}T05:00:00Z`) }, (l) => lines.push(l)).ingatkan_tagihan!;
  await task.run();
  return lines;
};
const recorder = (fail = false) => {
  const sent: { to: string; text: string; idempotencyKey?: string }[] = [];
  const sender = { provider: 'outbox', sendText: async (m: (typeof sent)[number]) => { if (fail) throw new Error(`boom ${m.to}`); sent.push(m); return { messageId: 'x' }; } } as unknown as WhatsAppSender;
  return { sent, sender };
};
const invoice = async (dueDate: string) => (await t.owner.db.insert(s.invoices).values({
  storeId, plan: 'pedagang', amount: 59000, periodStart: `2100-${String(++seq).padStart(2, '0')}-01`, periodEnd: '2101-01-01', dueDate,
}).returning())[0]!.id;

beforeAll(async () => {
  t = await createTestDatabase();
  const market = (await t.owner.db.insert(s.markets).values({ name: 'Pasar', city: 'Kota' }).returning())[0]!;
  const a = await createStoreWithData(t.owner.db, 'toko-a', market.id);
  storeId = a.storeId;
  ownerPhone = a.owner.phone;
});
afterAll(async () => t?.drop());

describe('the reminder text', () => {
  const row = { tagihan_id: 'x', jenis: 'h1' as const, no_wa: '+62811', nama_toko: 'Sayur Bu Sri', jumlah: '59000', jatuh_tempo: '2027-03-10' };
  it('says what is owed and links to the Langganan page, with no account number', () => {
    const text = reminderText(row, `${WEB}/`);
    expect(text).toContain('Sayur Bu Sri');
    expect(text).toContain('Rp59.000');
    expect(text).toContain('10 Mar 2027');
    expect(text).toContain(`${WEB}/pedagang/lainnya`);
    expect(text).not.toMatch(/\d{6,}/);
    expect(text).not.toMatch(/kamu/i);
  });
  it('is firmer on h5', () => {
    expect(reminderText({ ...row, jenis: 'h5' }, WEB)).toContain('masih belum kami terima');
  });
});

describe('the nightly reminder', () => {
  it('runs every morning at 09:00', () => {
    expect(scheduledTasks(t.worker.db, { sender: recorder().sender, webUrl: WEB }).ingatkan_tagihan!.pattern).toBe('0 9 * * *');
  });

  it('sends h1 once with a fixed key, records it, and does not send again when run twice', async () => {
    const id = await invoice('2027-03-10');
    const { sent, sender } = recorder();
    const first = await run('2027-03-11', sender);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: ownerPhone, idempotencyKey: `tagihan-${id}-h1` });
    // The date in the text is the due date as stored, whatever time zone this process runs in.
    expect(sent[0]!.text).toContain('10 Mar 2027');
    expect(first).toEqual(['Pengingat tagihan: 1 terkirim, 0 gagal']);
    expect(await run('2027-03-11', sender)).toEqual(['Pengingat tagihan: 0 terkirim, 0 gagal']);
    expect(sent).toHaveLength(1);
  });

  it('sends h5 later, and nothing from day 10', async () => {
    const { sent, sender } = recorder();
    await run('2027-03-15', sender);
    expect(sent.map((m) => m.idempotencyKey?.endsWith('-h5'))).toEqual([true]);
    await run('2027-03-20', sender);
    expect(sent).toHaveLength(1);
  });

  it('still sends after a day the worker missed', async () => {
    const id = await invoice('2027-04-10');
    const { sent, sender } = recorder();
    await run('2027-04-13', sender);
    expect(sent.map((m) => m.idempotencyKey)).toEqual([`tagihan-${id}-h1`]);
  });

  it('leaves a failed message unrecorded, so the next run tries again, and logs no number', async () => {
    await invoice('2027-05-10');
    const failing = recorder(true);
    const lines = await run('2027-05-11', failing.sender);
    expect(lines).toEqual(['Pengingat tagihan: 0 terkirim, 1 gagal (Error)']);
    expect(lines.join()).not.toContain(ownerPhone);
    const ok = recorder();
    await run('2027-05-12', ok.sender);
    expect(ok.sent).toHaveLength(1);
  });

  it('keeps going when one message fails, and logs only the kind of error', async () => {
    await invoice('2027-07-10');
    await invoice('2027-07-10');
    let calls = 0;
    const sent: string[] = [];
    const sender = { provider: 'outbox', sendText: async (m: { to: string }) => { if (++calls === 1) throw new TypeError(`boom ${m.to}`); sent.push(m.to); return { messageId: 'x' }; } } as unknown as WhatsAppSender;
    const lines = await run('2027-07-11', sender);
    expect(sent).toHaveLength(1);
    expect(lines).toEqual(['Pengingat tagihan: 1 terkirim, 1 gagal (TypeError)']);
    expect(lines.join()).not.toContain(ownerPhone);
  });

  it('skips an invoice that was paid', async () => {
    const id = await invoice('2027-06-10');
    await t.owner.pool.query("update tagihan set status = 'lunas', dibayar_pada = now() where id = $1", [id]);
    const { sent, sender } = recorder();
    await run('2027-06-11', sender);
    expect(sent).toHaveLength(0);
  });
});
