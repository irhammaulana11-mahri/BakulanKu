import { apiSchema, GRANTABLE_PERMISSIONS, phoneSchema } from '@bakulanku/shared';
import type { RequestInput, ResponseOf } from '@/lib/api';

export type StaffList = ResponseOf<'listStaff'>;
export type StaffMember = StaffList['items'][number];
export type StaffGrants = StaffMember['grants'];
export type StaffBody = RequestInput<'addStaff'>['body'];

/** What an employee may do on top of the everyday things, in the words an owner would use. */
export const GRANT_LABEL: Record<(typeof GRANTABLE_PERMISSIONS)[number], { label: string; description: string }> = {
  'pesanan.konfirmasi_harga': { label: 'Konfirmasi harga pesanan', description: 'Menimbang dan mengirim total final ke pembeli.' },
  'produk.ubah': { label: 'Ubah produk', description: 'Menambah, mengubah, dan menonaktifkan produk.' },
  'pengeluaran.catat': { label: 'Catat uang keluar', description: 'Mencatat pengeluaran toko.' },
  'kulakan.catat': { label: 'Catat kulakan', description: 'Mencatat belanja barang dan pemasok. Membatalkan kulakan hanya pemilik.' },
};

export const noGrants = (): StaffGrants => Object.fromEntries(GRANTABLE_PERMISSIONS.map((permission) => [permission, false])) as StaffGrants;

export interface StaffForm { name: string; phone: string; grants: StaffGrants }
export const emptyStaffForm = (): StaffForm => ({ name: '', phone: '', grants: noGrants() });

export function staffBody(form: StaffForm): { body: StaffBody } | { error: string; field: 'name' | 'phone' } {
  const name = form.name.trim().replace(/\s+/g, ' ');
  if (name.length < 2) return { error: 'Isi nama karyawan (minimal 2 huruf)', field: 'name' };
  if (name.length > 100) return { error: 'Nama terlalu panjang (maksimal 100 huruf)', field: 'name' };
  const phone = phoneSchema.safeParse(form.phone.replace(/[\s-]/g, ''));
  if (!phone.success) return { error: 'Nomor WhatsApp belum benar. Contoh: 0812 3456 7890', field: 'phone' };
  const body = apiSchema.staffCreateBody.safeParse({ name, phone: phone.data, grants: form.grants });
  return body.success ? { body: body.data } : { error: 'Data karyawan belum benar. Periksa lagi.', field: 'name' };
}

export const sameGrants = (a: StaffGrants, b: StaffGrants) => GRANTABLE_PERMISSIONS.every((permission) => a[permission] === b[permission]);
