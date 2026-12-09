import { describe, expect, it } from 'vitest';
import { bankBody, cleanNumber, emptyBankForm, formOf } from '@/lib/store/bank-account';

describe('cleanNumber', () => {
  it('drops spaces and hyphens people type or paste, and nothing else', () => {
    expect(cleanNumber('1234 5678-90')).toBe('1234567890');
    expect(cleanNumber(' 12 34 ')).toBe('1234');
    expect(cleanNumber('12a34')).toBe('12a34');
  });
});

describe('bankBody', () => {
  const form = { bankName: 'BCA', accountNumber: '1234 5678 90', accountHolder: '  Sri Wahyuni ' };
  it('sends the clean number and the trimmed name', () => {
    expect(bankBody(form)).toEqual({ body: { bankName: 'BCA', accountNumber: '1234567890', accountHolder: 'Sri Wahyuni' } });
  });
  it.each<[string, Partial<typeof form>, string]>([
    ['no bank', { bankName: '' }, 'Pilih bank'],
    ['a number that is too short', { accountNumber: '12345' }, 'Nomor rekening 6 sampai 20 angka'],
    ['a number with letters', { accountNumber: '12345abc' }, 'Nomor rekening hanya boleh angka'],
    ['no number', { accountNumber: '  ' }, 'Isi nomor rekening'],
    ['no holder', { accountHolder: ' ' }, 'Isi nama pemilik rekening'],
    ['a holder of one letter', { accountHolder: 'S' }, 'Nama pemilik rekening terlalu pendek'],
  ])('explains %s in everyday Indonesian', (_name, change, message) => {
    expect(bankBody({ ...form, ...change })).toEqual({ error: message });
  });
});

describe('the limits', () => {
  const form = { bankName: 'BCA', accountNumber: '1234567890', accountHolder: 'Sri' };
  it('accepts 6 and 20 digits and a holder of 2 letters, and refuses 21 digits', () => {
    expect('body' in bankBody({ ...form, accountNumber: '123456' })).toBe(true);
    expect('body' in bankBody({ ...form, accountNumber: '1'.repeat(20) })).toBe(true);
    expect('body' in bankBody({ ...form, accountHolder: 'Si' })).toBe(true);
    expect(bankBody({ ...form, accountNumber: '1'.repeat(21) })).toEqual({ error: 'Nomor rekening 6 sampai 20 angka' });
  });
  it('does not let a holder name over 100 characters through to the server', () => {
    expect('error' in bankBody({ ...form, accountHolder: 'S'.repeat(101) })).toBe(true);
  });
});

describe('the form the person starts from', () => {
  it('is empty for a store without an account, and never holds the old number: it has to be typed again', () => {
    expect(emptyBankForm).toEqual({ bankName: '', accountNumber: '', accountHolder: '' });
    const filled = formOf({ configured: true, bankName: 'BRI', accountNumberMasked: '••••7890', accountHolder: 'Sri', updatedAt: null });
    expect(filled).toEqual({ bankName: 'BRI', accountNumber: '', accountHolder: 'Sri' });
  });
});
