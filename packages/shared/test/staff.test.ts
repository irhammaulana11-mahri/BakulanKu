/** Staff accounts: what the owner may send, and what comes back. */
import { describe, expect, it } from 'vitest';
import { staffCreateBody, staffList, staffMember, staffUpdateBody } from '../src/api';
import { GRANTABLE_PERMISSIONS } from '../src/permissions';

const id = '11111111-1111-4111-8111-111111111111';

describe('adding an employee', () => {
  it('takes a name and a WhatsApp number, and optionally some grants', () => {
    expect(staffCreateBody.safeParse({ name: 'Sri', phone: '0812 3456 7890' }).success).toBe(true);
    expect(staffCreateBody.safeParse({ name: 'Sri', phone: '081234567890', grants: { 'produk.ubah': true } }).success).toBe(true);
  });

  it.each([
    { name: 'S', phone: '081234567890' }, { name: 'Sri', phone: '12345' }, { name: 'Sri' }, { phone: '081234567890' },
    { name: 'Sri', phone: '081234567890', role: 'pemilik' },
    { name: 'Sri', phone: '081234567890', grants: { 'kas.koreksi': true } },
    { name: 'Sri', phone: '081234567890', grants: { 'karyawan.kelola': true } },
    { name: 'Sri', phone: '081234567890', grants: { 'produk.ubah': 'ya' } },
  ])('refuses %j, so nothing outside the grantable permissions can be given', (input) => {
    expect(staffCreateBody.safeParse(input).success).toBe(false);
  });
});

describe('changing grants', () => {
  it('takes only grantable permissions', () => {
    expect(staffUpdateBody.safeParse({ grants: { 'pengeluaran.catat': false } }).success).toBe(true);
    expect(staffUpdateBody.safeParse({ grants: { 'rekening.ubah': true } }).success).toBe(false);
    expect(staffUpdateBody.safeParse({}).success).toBe(false);
  });
});

describe('the answers', () => {
  const member = {
    userId: id, name: 'Sri', phone: '••••7890', createdAt: '2026-12-10T05:00:00.000Z',
    grants: Object.fromEntries(GRANTABLE_PERMISSIONS.map((permission) => [permission, false])),
  };

  it('shows every grantable switch, on or off, and the plan limit', () => {
    expect(staffMember.safeParse(member).success).toBe(true);
    expect(staffList.safeParse({ items: [member], limit: 1 }).success).toBe(true);
    expect(staffList.safeParse({ items: [], limit: -1 }).success).toBe(false);
  });
});
