import { describe, expect, it } from 'vitest';
import { buildCustomerBody, checkAmount, hasCustomerErrors, roomLeft, validateCustomer } from '@/lib/merchant/bon';

describe('customer form', () => {
  it('needs a name; the number and the limit may be left empty', () => {
    expect(validateCustomer({ name: ' ', phone: '', creditLimit: null }).name).toBeTruthy();
    expect(hasCustomerErrors(validateCustomer({ name: 'Bu Rina', phone: '', creditLimit: null }))).toBe(false);
  });
  it('rejects a number that is not an Indonesian mobile, and a limit of zero', () => {
    expect(validateCustomer({ name: 'A', phone: '12345', creditLimit: null }).phone).toBeTruthy();
    expect(validateCustomer({ name: 'A', phone: '', creditLimit: 0 }).creditLimit).toBeTruthy();
    expect(hasCustomerErrors(validateCustomer({ name: 'A', phone: '0812 3456 7890', creditLimit: 5000 }))).toBe(false);
  });
  it('sends the number in +62 form and leaves out what was not filled in', () => {
    expect(buildCustomerBody({ name: ' Bu Rina ', phone: '0812 3456 7890', creditLimit: 200_000 }))
      .toEqual({ name: 'Bu Rina', phone: '+6281234567890', creditLimit: 200_000 });
    expect(buildCustomerBody({ name: 'Pak Eko', phone: ' ', creditLimit: null })).toEqual({ name: 'Pak Eko' });
  });
});

describe('amounts', () => {
  it('needs a positive amount no bigger than the room', () => {
    expect(checkAmount(null, null, 'x').ok).toBe(false);
    expect(checkAmount(0, null, 'x').ok).toBe(false);
    expect(checkAmount(500, null, 'x')).toEqual({ ok: true });
    expect(checkAmount(501, 500, 'Terlalu besar')).toEqual({ ok: false, error: 'Terlalu besar' });
    expect(checkAmount(500, 500, 'x')).toEqual({ ok: true });
  });
  it('knows how much more bon fits under the limit', () => {
    expect(roomLeft({ creditLimit: null, balance: 9_000 })).toBeNull();
    expect(roomLeft({ creditLimit: 100_000, balance: 60_000 })).toBe(40_000);
    expect(roomLeft({ creditLimit: 100_000, balance: 120_000 })).toBe(0);
  });
});
