import { describe, expect, it } from 'vitest';
import { emptyStaffForm, noGrants, sameGrants, staffBody } from '@/lib/store/staff';

const form = { ...emptyStaffForm(), name: '  Rina   Sari ', phone: '0812 3456-7890' };

describe('staffBody', () => {
  it('cleans the name and the number, and sends every switch', () => {
    const result = staffBody({ ...form, grants: { ...noGrants(), 'produk.ubah': true } });
    expect(result).toEqual({ body: { name: 'Rina Sari', phone: '+6281234567890', grants: { 'pesanan.konfirmasi_harga': false, 'produk.ubah': true, 'pengeluaran.catat': false, 'kulakan.catat': false } } });
  });
  it.each<[string, Partial<typeof form>, string, string]>([
    ['no name', { name: ' ' }, 'name', 'Isi nama karyawan'],
    ['a one-letter name', { name: 'R' }, 'name', 'minimal 2'],
    ['a name that is too long', { name: 'a'.repeat(101) }, 'name', 'terlalu panjang'],
    ['a number that is not a phone', { phone: '12345' }, 'phone', 'Nomor WhatsApp belum benar'],
    ['no number', { phone: '' }, 'phone', 'Nomor WhatsApp belum benar'],
  ])('refuses %s and says which field', (_label, change, field, text) => {
    const result = staffBody({ ...form, ...change });
    expect(result).toMatchObject({ field });
    expect('error' in result && result.error).toContain(text);
  });
});

describe('staffBody edges', () => {
  it.each(['+6281234567890', '6281234567890', '081234567890'])('takes %s', (phone) => {
    expect(staffBody({ ...form, phone })).toMatchObject({ body: { phone: '+6281234567890' } });
  });
  it('takes a name of exactly 2 and exactly 100 letters', () => {
    expect(staffBody({ ...form, name: 'Ri' })).toHaveProperty('body');
    expect(staffBody({ ...form, name: 'a'.repeat(100) })).toHaveProperty('body');
  });
});

describe('sameGrants', () => {
  it('sees a changed switch', () => {
    expect(sameGrants(noGrants(), noGrants())).toBe(true);
    expect(sameGrants(noGrants(), { ...noGrants(), 'pengeluaran.catat': true })).toBe(false);
  });
});
