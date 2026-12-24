import { describe, expect, it } from 'vitest';
import { GRANTABLE_PERMISSIONS, PERMISSIONS, SENSITIVE_PERMISSIONS, hasPermission, withheldFromWorker, type Membership, type Permission } from '../src/permissions';

const owner: Membership = { role: 'pemilik', grants: {} };
const staff = (grants: Membership['grants'] = {}): Membership => ({ role: 'karyawan', grants });

describe('permissions', () => {
  it('gives the owner everything', () => {
    for (const p of PERMISSIONS) expect(hasPermission(owner, p)).toBe(true);
  });
  it('gives staff daily operations by default, nothing sensitive', () => {
    expect(hasPermission(staff(), 'pesanan.proses')).toBe(true);
    expect(hasPermission(staff(), 'bon.lihat')).toBe(true);
    expect(hasPermission(staff(), 'stok.lihat')).toBe(true);
    expect(hasPermission(staff(), 'pesanan.konfirmasi_harga')).toBe(false);
    expect(hasPermission(staff(), 'kas.lihat_laporan')).toBe(false);
  });
  it('lets the owner switch on exactly four permissions', () => {
    expect([...GRANTABLE_PERMISSIONS]).toEqual(['pesanan.konfirmasi_harga', 'produk.ubah', 'pengeluaran.catat', 'kulakan.catat']);
    for (const p of GRANTABLE_PERMISSIONS) expect(hasPermission(staff({ [p]: true }), p)).toBe(true);
  });
  it.each([
    'kas.lihat_laporan', 'kas.koreksi', 'pesanan.batalkan', 'karyawan.kelola',
    'rekening.ubah', 'langganan.kelola', 'toko.pengaturan', 'bon.kelola', 'stok.opname', 'wa.ubah', 'toko.blokir_nomor', 'tim.kelola',
  ] as const)('ignores a forged grant of owner-only %s', (p) => {
    expect(hasPermission(staff({ [p]: true }), p)).toBe(false);
  });
  it('gives buyers and non-members nothing', () => {
    for (const p of PERMISSIONS) {
      expect(hasPermission({ role: 'pembeli', grants: { [p]: true } }, p)).toBe(false);
      expect(hasPermission(null, p)).toBe(false);
    }
  });
});

describe('team permissions', () => {
  it('lets only the owner manage the team, and lets staff record their own attendance', () => {
    expect(hasPermission(owner, 'tim.kelola')).toBe(true);
    expect(hasPermission(staff(), 'tim.kelola')).toBe(false);
    expect(hasPermission(staff(), 'absensi.mandiri')).toBe(true);
    expect(hasPermission({ role: 'pembeli', grants: {} }, 'absensi.mandiri')).toBe(false);
  });
  it('does not make team management sensitive (no fresh code for the daily attendance), and never grantable', () => {
    expect(Object.keys(SENSITIVE_PERMISSIONS)).not.toContain('tim.kelola');
    expect(GRANTABLE_PERMISSIONS as readonly string[]).not.toContain('tim.kelola');
  });
});

describe('sensitive permissions', () => {
  it('are the owner-only actions of rule 4, plus stock correction', () => {
    expect(Object.keys(SENSITIVE_PERMISSIONS).sort()).toEqual(
      ['karyawan.kelola', 'kas.koreksi', 'kulakan.batalkan', 'lapak.kelola', 'pesanan.batalkan', 'rekening.ubah', 'stok.opname', 'toko.blokir_nomor', 'wa.ubah']);
  });
  it('can never be granted to staff', () => {
    for (const p of Object.keys(SENSITIVE_PERMISSIONS)) {
      expect(GRANTABLE_PERMISSIONS as readonly string[]).not.toContain(p);
      expect(hasPermission({ role: 'karyawan', grants: { [p]: true } }, p as never)).toBe(false);
    }
  });
});

describe('withheldFromWorker (TIM-1b)', () => {
  const withhold = (withheld: readonly Permission[]) => ({ role: 'karyawan' as const, grants: {}, withheld });
  it('keeps the Kasir for an unlinked employee and for an active kasir worker, in any case and spacing', () => {
    expect(withheldFromWorker(null)).toEqual([]);
    expect(withheldFromWorker({ task: ' Kasir ', active: true })).toEqual([]);
    expect(hasPermission(withhold(withheldFromWorker(null)), 'kasir.transaksi')).toBe(true);
  });
  it('takes the Kasir from any other task and from a stopped worker', () => {
    expect(hasPermission(withhold(withheldFromWorker({ task: 'helper', active: true })), 'kasir.transaksi')).toBe(false);
    expect(hasPermission(withhold(withheldFromWorker({ task: 'kasir', active: false })), 'kasir.transaksi')).toBe(false);
    expect(hasPermission(withhold(withheldFromWorker({ task: 'helper', active: true })), 'pesanan.lihat')).toBe(true);
  });
  it('never limits the owner', () => {
    expect(hasPermission({ role: 'pemilik', grants: {}, withheld: ['kasir.transaksi'] }, 'kasir.transaksi')).toBe(true);
  });
});
