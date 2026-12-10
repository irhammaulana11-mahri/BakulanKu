import { describe, expect, it } from 'vitest';
import { hashPassword, passwordProblem, spendPasswordTime, verifyPassword } from '../src/admin-password';

describe('admin passwords', () => {
  it('verifies the right password, refuses a wrong one, and salts every hash', async () => {
    const a = await hashPassword('kalimat-panjang-yang-rahasia');
    const b = await hashPassword('kalimat-panjang-yang-rahasia');
    expect(a).not.toBe(b);
    expect(a.startsWith('scrypt$131072$8$1$')).toBe(true);
    expect(await verifyPassword('kalimat-panjang-yang-rahasia', a)).toBe(true);
    expect(await verifyPassword('kalimat-panjang-yang-rahasiA', a)).toBe(false);
  }, 20_000);
  it('refuses a malformed stored hash instead of throwing', async () => {
    expect(await verifyPassword('apa saja', 'bukan-hash')).toBe(false);
    expect(await verifyPassword('apa saja', 'scrypt$1$2$3$x')).toBe(false);
    expect(await verifyPassword('apa saja', 'scrypt$abc$8$1$aa$bb')).toBe(false);
    expect(await verifyPassword('apa saja', 'scrypt$1073741824$8$1$aa$bb')).toBe(false);
    expect(await verifyPassword('x'.repeat(5000), await hashPassword('kalimat-panjang-yang-rahasia'))).toBe(false);
  });
  it('spends the time of a check for an unknown e-mail and says no', async () => {
    expect(await spendPasswordTime('apa saja')).toBe(false);
  }, 20_000);
  it('applies the password policy', () => {
    expect(passwordProblem('pendek', 'a@b.id')).toMatch(/14 karakter/);
    expect(passwordProblem('k'.repeat(10) + 'abcdefghij'.repeat(20), 'a@b.id')).toMatch(/paling banyak/);
    expect(passwordProblem('irham.maulana@contoh.id', 'irham.maulana@contoh.id')).toMatch(/surel/);
    expect(passwordProblem('irham-maulana-2026-ok', 'irham.maulana@contoh.id')).toBeNull();
    expect(passwordProblem('aaaaaaaaaaaaaaaaaa', 'x@y.id')).toMatch(/mudah ditebak/);
    expect(passwordProblem('katasandiadmin', 'x@y.id')).toMatch(/mudah ditebak/);
    expect(passwordProblem('kuda-hijau-menyeberang-jalan', 'x@y.id')).toBeNull();
  });
});
