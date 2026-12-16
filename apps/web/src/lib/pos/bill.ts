import { ApiError, errorMessage, type ResponseOf } from '@/lib/api';
import { todayIsoDate } from '@/lib/merchant/cash';

export type PosBill = ResponseOf<'listPosBills'>['items'][number];
export type PosBillItem = PosBill['items'][number];

export const MAX_BILL_BUYER_NAME = 40;
export const MIN_BILL_BUYER_NAME = 2;
export const BILL_FULL_MESSAGE = 'Bill terbuka sudah 5. Bayar atau batalkan salah satu dulu.';

/** Validates the customer/table name entered when opening a bill (2–40 chars after trim). */
export function validateBillBuyerName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) return 'Nama pemesan wajib diisi.';
  if (trimmed.length < MIN_BILL_BUYER_NAME) return 'Nama pemesan minimal 2 huruf.';
  if (trimmed.length > MAX_BILL_BUYER_NAME) return 'Nama pemesan maksimal 40 huruf.';
  return null;
}

/** True when the bill was opened on an earlier calendar day in Asia/Jakarta (the contract's only store timezone). */
export function isBillFromYesterday(createdAt: string, now: Date = new Date()): boolean {
  return todayIsoDate(new Date(createdAt)) < todayIsoDate(now);
}

/** Human-readable elapsed time since the bill was opened. */
export function formatBillAge(createdAt: string, now: Date = new Date()): string {
  const diffMs = Math.max(0, now.getTime() - new Date(createdAt).getTime());
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return 'Baru saja';
  if (minutes < 60) return `${minutes} menit`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam`;
  const days = Math.floor(hours / 24);
  return `${days} hari`;
}

/** Active (non-cancelled) lines on an open bill. */
export function activeBillItems(bill: Pick<PosBill, 'items'>): PosBillItem[] {
  return bill.items.filter((item) => item.status !== 'dibatalkan');
}

/** Running total of an open bill: always prefers `finalTotal` over `estimatedTotal`. */
export function billDisplayTotal(bill: Pick<PosBill, 'finalTotal' | 'estimatedTotal'>): number {
  return bill.finalTotal ?? bill.estimatedTotal;
}

/** Friendly Indonesian error message ("Anda") for open-bill operations, including reload guidance on `kunci_dipakai`. */
export function billErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'bill_penuh':
        return BILL_FULL_MESSAGE;
      case 'bill_kosong':
        return error.message || 'Bill masih kosong. Tambahkan barang dulu sebelum membayar, atau batalkan bill Anda.';
      case 'bill_sudah_ditutup':
        return error.message || 'Bill ini sudah dibayar atau dibatalkan. Muat ulang daftar bill Anda.';
      case 'baris_sudah_dibatalkan':
        return error.message || 'Barang ini sudah dibatalkan sebelumnya.';
      case 'baris_tidak_ada':
        return error.message || 'Barang di bill ini tidak ditemukan. Muat ulang daftar bill Anda.';
      case 'bill_belum_dibayar':
        return error.message || 'Bill ini belum dibayar. Gunakan Batalkan bill bila ingin membatalkannya.';
      case 'kunci_dipakai':
        return 'Permintaan sebelumnya berbeda atau sudah diproses. Muat ulang halaman lalu coba lagi.';
      case 'transaksi_penuh':
        return error.message || 'Batas transaksi bulanan paket Anda sudah penuh.';
      case 'melebihi_batas_bon':
        return error.message || 'Total bill ini melewati batas bon pelanggan yang Anda pilih.';
      case 'stok_kurang':
        return error.message || 'Stok barang tidak cukup untuk jumlah ini. Periksa lagi stok Anda.';
      default:
        return error.message;
    }
  }
  return errorMessage(error);
}
