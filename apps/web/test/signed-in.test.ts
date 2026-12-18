import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSignedIn, hasSignedInHint, homeFor, rememberSignedIn } from '../src/lib/signed-in';

const me = (isPlatformAdmin: boolean, roles: string[]) => ({ user: { isPlatformAdmin }, stores: roles.map((role) => ({ role })) });

describe('the page a signed-in person belongs on', () => {
  it('is the admin page for an admin, even one who also has a stall', () => {
    expect(homeFor(me(true, []))).toBe('/admin');
    expect(homeFor(me(true, ['pemilik']))).toBe('/admin');
  });
  it('is the stall for an owner or an employee', () => {
    expect(homeFor(me(false, ['pemilik']))).toBe('/pedagang/pesanan');
    expect(homeFor(me(false, ['karyawan']))).toBe('/pedagang/pesanan');
  });
  it('is nowhere for a buyer, who has no home page yet', () => {
    expect(homeFor(me(false, []))).toBeNull();
    expect(homeFor(me(false, ['pembeli']))).toBeNull();
  });
});

describe('the sign-in hint on this device', () => {
  const saved = new Map<string, string>();
  beforeEach(() => {
    saved.clear();
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) } });
  });
  it('is set after signing in and gone after signing out, and holds nothing about the person', () => {
    expect(hasSignedInHint()).toBe(false);
    rememberSignedIn();
    expect(hasSignedInHint()).toBe(true);
    expect([...saved.values()].join('')).toBe('1');
    forgetSignedIn();
    expect(hasSignedInHint()).toBe(false);
  });
});
