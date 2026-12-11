import { describe, expect, it } from 'vitest';
import { cancelBody, invoiceBody, markPaidBody, platformAccountBody, priceBody, priceFor, priceFormOf, priceText, suggestTicket, whyErrors, type PriceList } from '../src/lib/admin/billing';

const why = { ticket: ' TKT-1 ', reason: ' Transfer sudah masuk ' };
const list = (a: (number | null)[]): PriceList => ({
  items: [['pedagang', 'bulanan'], ['pedagang', 'tahunan'], ['juragan', 'bulanan'], ['juragan', 'tahunan']].map(([plan, cycle], i) => ({
    plan: plan as 'pedagang', cycle: cycle as 'bulanan', amount: a[i]!, updatedAt: null,
  })),
});

describe('a ticket and a reason', () => {
  it('are both needed, the reason with five letters at least', () => {
    expect(whyErrors({ ticket: '', reason: 'x' })).toEqual({ ticket: 'Isi nomor tiket', reason: 'Tulis alasan, minimal 5 huruf' });
    expect(whyErrors(why)).toEqual({});
  });
});

describe('prices', () => {
  const current = list([29000, null, 59000, null]);
  it('fills the form from the list, blank for no price', () => {
    expect(priceFormOf(current)).toEqual({ 'pedagang/bulanan': '29000', 'pedagang/tahunan': '', 'juragan/bulanan': '59000', 'juragan/tahunan': '' });
  });
  it('sends only the lines that changed, trimmed', () => {
    const form = { ...priceFormOf(current), 'pedagang/tahunan': '290.000', 'juragan/bulanan': '' };
    expect(priceBody(form, current, why)).toEqual({ body: {
      items: [{ plan: 'pedagang', cycle: 'tahunan', amount: 290000 }, { plan: 'juragan', cycle: 'bulanan', amount: null }],
      ticketNumber: 'TKT-1', reason: 'Transfer sudah masuk',
    } });
  });
  it('treats 0 as free, not as blank', () => {
    const body = priceBody({ ...priceFormOf(current), 'pedagang/tahunan': '0' }, current, why);
    expect('body' in body && body.body.items[0]).toEqual({ plan: 'pedagang', cycle: 'tahunan', amount: 0 });
  });
  it('says so when nothing changed, and for letters or a price that is too large', () => {
    expect(priceBody(priceFormOf(current), current, why)).toEqual({ error: 'Belum ada harga yang diubah' });
    expect(priceBody({ ...priceFormOf(current), 'pedagang/tahunan': '12a' }, current, why)).toEqual({ error: 'Harga hanya boleh angka, dalam rupiah penuh' });
    expect('error' in priceBody({ ...priceFormOf(current), 'pedagang/tahunan': '100000001' }, current, why)).toBe(true);
    expect('error' in priceBody({ ...priceFormOf(current), 'pedagang/tahunan': '-5' }, current, why)).toBe(true);
  });
  it('names the three states of a price in everyday words', () => {
    expect(priceText(null)).toBe('Belum diatur');
    expect(priceText(0)).toBe('Gratis');
    expect(priceText(29000)).toMatch(/29\.000/);
  });
});

describe('the platform account', () => {
  const form = { bankName: 'BCA', accountNumber: '5550 1234-56', accountHolder: ' PT Contoh ' };
  it('cleans the number like a store account and adds the ticket and reason', () => {
    expect(platformAccountBody(form, why, '123456')).toEqual({ body: { bankName: 'BCA', accountNumber: '5550123456', accountHolder: 'PT Contoh', totpCode: '123456', ticketNumber: 'TKT-1', reason: 'Transfer sudah masuk' } });
  });
  it('shares the account errors', () => {
    expect(platformAccountBody({ ...form, bankName: '' }, why, '123456')).toEqual({ error: 'Pilih bank' });
    expect(platformAccountBody({ ...form, accountNumber: '12' }, why, '123456')).toEqual({ error: 'Nomor rekening 6 sampai 20 angka' });
    expect(platformAccountBody(form, why, '12345')).toEqual({ error: 'Masukkan kode authenticator yang baru (6 angka)' });
    expect(platformAccountBody(form, why, '')).toEqual({ error: 'Masukkan kode authenticator yang baru (6 angka)' });
  });
});

describe('an invoice', () => {
  const form = { plan: 'pedagang' as const, cycle: 'bulanan' as const, periodStart: '2027-01-31', dueDate: '' };
  it('is asked for by plan, cycle and period, with no amount', () => {
    const result = invoiceBody(form, why);
    expect(result).toEqual({ body: { plan: 'pedagang', cycle: 'bulanan', periodStart: '2027-01-31', ticketNumber: 'TKT-1', reason: 'Transfer sudah masuk' } });
    expect(JSON.stringify(result)).not.toContain('amount');
  });
  it('sends a due date only when one is chosen, and not before the start', () => {
    expect(invoiceBody({ ...form, dueDate: '2027-02-07' }, why)).toMatchObject({ body: { dueDate: '2027-02-07' } });
    expect(invoiceBody({ ...form, dueDate: '2027-01-01' }, why)).toEqual({ error: 'Jatuh tempo tidak boleh sebelum periode mulai' });
    expect(invoiceBody({ ...form, periodStart: '' }, why)).toEqual({ error: 'Pilih tanggal mulai periode' });
  });
  it('shows the amount it would have, and does not allow what the server refuses', () => {
    const prices = list([29000, null, 59000, 0]);
    expect(priceFor(prices, 'pedagang', 'bulanan')).toEqual({ text: expect.stringMatching(/29\.000/), canIssue: true });
    expect(priceFor(prices, 'pedagang', 'tahunan').canIssue).toBe(false);
    expect(priceFor(prices, 'juragan', 'tahunan')).toMatchObject({ canIssue: false, text: expect.stringContaining('gratis') });
    expect(priceFor(undefined, 'pedagang', 'bulanan').canIssue).toBe(false);
  });
  it('needs a transfer note to be marked paid, and cancels with a ticket and a reason only', () => {
    expect(markPaidBody(' ', why)).toEqual({ error: 'Isi catatan transfer, mis. nomor bukti' });
    expect(markPaidBody(' TRF-1 ', why)).toEqual({ body: { reference: 'TRF-1', ticketNumber: 'TKT-1', reason: 'Transfer sudah masuk' } });
    expect(cancelBody(why)).toEqual({ ticketNumber: 'TKT-1', reason: 'Transfer sudah masuk' });
  });
});

describe('suggestTicket', () => {
  it('suggests TKT, the day and four digits, which the admin may replace with the real ticket number', () => {
    expect(suggestTicket(new Date(2026, 11, 12, 9, 30), () => 0.4821)).toBe('TKT-20261212-4821');
    expect(suggestTicket(new Date(2026, 0, 5), () => 0)).toBe('TKT-20260105-0000');
    expect(suggestTicket(new Date(2026, 0, 5), () => 0.99999)).toBe('TKT-20260105-9999');
  });

  it('is accepted as a ticket number: not empty and within the 60 characters the API allows', () => {
    const ticket = suggestTicket();
    expect(ticket).toMatch(/^TKT-\d{8}-\d{4}$/);
    expect(whyErrors({ ticket, reason: 'Pedagang minta turun paket' })).toEqual({});
  });
});
