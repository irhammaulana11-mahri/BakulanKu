import { describe, expect, it } from 'vitest';
import { destinationAfterAdminLogin, destinationAfterLogin, digitsOnly, secondsLeft } from '@/lib/login';

const admin = { isPlatformAdmin: true };
const merchant = { isPlatformAdmin: false };

describe('destinationAfterLogin', () => {
  it('goes home for the role when no page was asked for', () => {
    expect(destinationAfterLogin(admin, null)).toBe('/admin');
    expect(destinationAfterLogin(merchant, null)).toBe('/pedagang/pesanan');
  });

  it('returns to a page on this site', () => {
    expect(destinationAfterLogin(merchant, '/pedagang/kas?tab=hari')).toBe('/pedagang/kas?tab=hari');
  });

  it.each([
    'https://evil.example/x', '//evil.example', '/\\evil.example', '/\t/evil.example', '/.//evil.example',
    'javascript:alert(1)', 'admin', '', '/masuk', '//[::1', '/\\[::1',
  ])('never follows %j', (next) => {
    expect(destinationAfterLogin(admin, next)).toBe('/admin');
  });
});

describe('destinationAfterAdminLogin', () => {
  it('goes to the admin home, or to a page under /admin', () => {
    expect(destinationAfterAdminLogin(null)).toBe('/admin');
    expect(destinationAfterAdminLogin('/admin/audit?storeId=1')).toBe('/admin/audit?storeId=1');
    expect(destinationAfterAdminLogin('/admin')).toBe('/admin');
    expect(destinationAfterAdminLogin('/admin?tab=1')).toBe('/admin?tab=1');
  });

  it.each(['/pedagang/pesanan', '/admin/masuk', '/masuk', '/administrator', '//evil.example', 'https://evil.example/admin', '/adminx/y', '/admin/masuk/', '/admin/../pedagang/pesanan', '/\\evil.example'])(
    'never leaves /admin: %j', (next) => {
      expect(destinationAfterAdminLogin(next)).toBe('/admin');
    });
});

describe('code entry', () => {
  it('keeps only the six digits, so a pasted "123 456" works', () => {
    expect(digitsOnly('123 456')).toBe('123456');
    expect(digitsOnly('kode: 12-34-56-78')).toBe('123456');
  });

  it('counts the resend wait down to zero from a deadline', () => {
    expect(secondsLeft(45_000, 0)).toBe(45);
    expect(secondsLeft(45_000, 44_001)).toBe(1);
    expect(secondsLeft(45_000, 90_000)).toBe(0);
  });
});
