export const STORE_ROLES = ['pemilik', 'karyawan', 'pembeli'] as const;
export type StoreRole = (typeof STORE_ROLES)[number];

export const PERMISSIONS = [
  'pesanan.lihat', 'pesanan.proses', 'pesanan.konfirmasi_harga', 'pesanan.batalkan',
  'kasir.transaksi',
  'produk.lihat', 'produk.ubah',
  'stok.lihat', 'stok.opname',
  'pengeluaran.catat',
  'kulakan.catat', 'kulakan.batalkan',
  'kas.lihat_laporan', 'kas.koreksi',
  'bon.lihat', 'bon.kelola',
  'karyawan.kelola', 'lapak.kelola', 'rekening.ubah', 'toko.pengaturan', 'langganan.kelola', 'wa.ubah',
  'toko.blokir_nomor',
  // The team of a stall (workers, their tasks and attendance): the owner only, never granted. Not sensitive: recording attendance is daily work.
  'tim.kelola',
  // A worker with an account records their own attendance.
  'absensi.mandiri',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Permissions the owner can switch on or off per employee. */
export const GRANTABLE_PERMISSIONS = [
  'pesanan.konfirmasi_harga', 'produk.ubah', 'pengeluaran.catat', 'kulakan.catat',
] as const satisfies readonly Permission[];

/**
 * Owner-only actions that are audit-logged, refused attempts included (rule 4), with the audit category.
 * None of them is grantable.
 */
export const SENSITIVE_PERMISSIONS = {
  'pesanan.batalkan': 'keuangan',
  'kas.koreksi': 'keuangan',
  'rekening.ubah': 'keuangan',
  'stok.opname': 'keuangan',
  // Cancelling a purchase reverses its stock, its expense and its cash entry.
  'kulakan.batalkan': 'keuangan',
  'karyawan.kelola': 'akun',
  // Adding a further stall creates a store and puts the owner in it.
  'lapak.kelola': 'akun',
  // The store's own WhatsApp session key (W-07d 3c): setting or releasing it changes who sends the store's messages.
  'wa.ubah': 'pengaturan',
  // Blocking a number turns a customer away from the store, and nothing tells the owner: only the owner, after a fresh check.
  'toko.blokir_nomor': 'pengaturan',
} as const satisfies Partial<Record<Permission, 'keuangan' | 'akun' | 'pengaturan'>>;

export const isSensitive = (permission: Permission): permission is keyof typeof SENSITIVE_PERMISSIONS =>
  permission in SENSITIVE_PERMISSIONS;

const STAFF_DEFAULTS: readonly Permission[] = [
  'pesanan.lihat', 'pesanan.proses', 'kasir.transaksi', 'produk.lihat', 'bon.lihat', 'stok.lihat', 'absensi.mandiri',
];

/**
 * TIM-1b: an employee who is linked to a worker of the stall uses the Kasir only while that worker is active and the task is kasir.
 * An employee who is linked to no worker keeps the everyday set as before.
 */
export const KASIR_TASK = 'kasir';
export const isKasirTask = (task: string): boolean => task.trim().toLowerCase() === KASIR_TASK;
export function withheldFromWorker(worker: { task: string; active: boolean } | null): readonly Permission[] {
  return worker && !(worker.active && isKasirTask(worker.task)) ? ['kasir.transaksi'] : [];
}

export interface Membership {
  role: StoreRole;
  /** The `anggota_toko.izin` JSON column. */
  grants: Partial<Record<Permission, boolean>>;
  /** Taken away from an employee whatever the defaults and grants say (see `withheldFromWorker`). Never applies to the owner. */
  withheld?: readonly Permission[];
}

/**
 * The only place a role is looked at. Everything else asks for a permission.
 * Grants outside GRANTABLE_PERMISSIONS are ignored, so a tampered row cannot escalate.
 */
export function hasPermission(membership: Membership | null, permission: Permission): boolean {
  if (!membership) return false;
  switch (membership.role) {
    case 'pemilik':
      return true;
    case 'karyawan':
      if (membership.withheld?.includes(permission)) return false;
      return (
        STAFF_DEFAULTS.includes(permission) ||
        ((GRANTABLE_PERMISSIONS as readonly Permission[]).includes(permission) &&
          membership.grants[permission] === true)
      );
    case 'pembeli':
      return false;
  }
}
