/** Turns the database's own refusals into answers a merchant can act on. */
interface PgError {
  code?: string;
  constraint?: string;
  message?: string;
}

const pgErrorOf = (error: unknown): PgError | null => {
  for (let current = error as { cause?: unknown } | null; current; current = current.cause as typeof current) {
    if (typeof (current as PgError).code === 'string' && (current as PgError).code!.length === 5) return current as PgError;
  }
  return null;
};

export interface Refusal {
  status: number;
  code: string;
  message: string;
}

/** The one sentence for a stall name that another stall already carries (migration 0044). */
export const NAME_TAKEN = 'Nama toko ini sudah dipakai lapak lain. Tambahkan ciri khas, misalnya nama Anda atau patokan lokasi.';

export const BACKUP_BUSY = 'Pencadangan sedang diminta atau berjalan. Tunggu sampai selesai.';
export const BACKUP_VERIFY_BUSY = 'Pemeriksaan pencadangan sedang diminta atau berjalan. Tunggu sampai selesai.';
export const BACKUP_FILE_GONE = 'Hanya pencadangan yang berhasil dan berkasnya masih ada di server yang bisa diperiksa.';

const BY_CONSTRAINT: Record<string, Refusal> = {
  cadangan_database_satu_terbuka: { status: 409, code: 'cadangan_berjalan', message: BACKUP_BUSY },
  cadangan_database_satu_verifikasi: { status: 409, code: 'verifikasi_berjalan', message: BACKUP_VERIFY_BUSY },
  toko_nama_unik: { status: 409, code: 'nama_toko_dipakai', message: NAME_TAKEN },
  toko_slug_unique: { status: 409, code: 'slug_dipakai', message: 'Link toko ini sudah dipakai toko lain. Pilih link lain.' },
  pendaftaran_aktif_per_nomor: {
    status: 409, code: 'pendaftaran_aktif',
    message: 'Nomor ini sudah punya pendaftaran yang sedang diperiksa admin. Kabarnya kami kirim lewat WhatsApp paling lambat 1×24 jam.',
  },
  permohonan_terbuka: { status: 409, code: 'permohonan_terbuka', message: 'Anda masih punya permohonan paket yang belum selesai. Selesaikan atau batalkan dulu.' },
  produk_barcode_per_toko: { status: 409, code: 'barcode_dipakai', message: 'Barcode ini sudah dipakai barang lain di toko Anda.' },
  produk_satuan_nama: { status: 400, code: 'satuan_ganda', message: 'Barang ini sudah punya satuan dengan nama itu.' },
  shift_kasir_satu_buka: { status: 409, code: 'shift_sudah_buka', message: 'Masih ada shift yang terbuka di lapak ini. Tutup dulu sebelum membuka yang baru.' },
  pelanggan_nama_unik: { status: 409, code: 'pelanggan_sudah_ada', message: 'Sudah ada pelanggan dengan nama itu.' },
  pelanggan_no_wa_unik: { status: 409, code: 'nomor_dipakai', message: 'Nomor itu sudah dipakai pelanggan lain.' },
  pemasok_nama_unik: { status: 409, code: 'pemasok_sudah_ada', message: 'Sudah ada pemasok dengan nama itu.' },
  kulakan_tanggal_wajar: { status: 400, code: 'tanggal_lama', message: 'Tanggal kulakan terlalu lama.' },
  kategori_nama_unik: { status: 409, code: 'kategori_sudah_ada', message: 'Kategori dengan nama itu sudah ada.' },
  pengaturan_wa_toko_konfigurasi: { status: 400, code: 'data_tidak_valid', message: 'Alamat atau batas waktu WhatsApp lapak belum benar. Periksa lagi.' },
  // The same client key reused for another debt note (a bon sale races another with the same key): answer like the sequential case does.
  piutang_idempotensi: { status: 409, code: 'kunci_dipakai', message: 'Permintaan ini sudah dipakai untuk catatan bon lain. Muat ulang lalu coba lagi.' },
  kemasan_lacak_stok: { status: 400, code: 'kemasan_lacak_stok', message: 'Stok barang kemasan wajib dicatat.' },
};

/** The name of the constraint a database error broke, when it is one. */
export const constraintOf = (error: unknown): string | undefined => pgErrorOf(error)?.constraint;

export function refusalFor(error: unknown): Refusal | null {
  const pg = pgErrorOf(error);
  if (!pg) return null;
  if (pg.constraint && BY_CONSTRAINT[pg.constraint]) return BY_CONSTRAINT[pg.constraint]!;
  if (pg.message?.includes('not a tobacco unit')) {
    return { status: 400, code: 'satuan_tembakau', message: 'Rokok hanya boleh dijual per bungkus, slop, atau dus.' };
  }
  if (pg.message === 'store not found') return { status: 404, code: 'toko_tidak_terdaftar', message: 'Toko tidak ditemukan.' };
  if (pg.message?.includes("only the store's owner can reactivate it")) {
    return { status: 403, code: 'bukan_pemilik', message: 'Hanya pemilik toko yang bisa mengaktifkan kembali toko ini.' };
  }
  if (pg.message?.includes('only an admin can reactivate it')) {
    return {
      status: 409, code: 'toko_tidak_bisa_diaktifkan_sendiri',
      message: 'Toko ini dinonaktifkan oleh admin, bukan otomatis. Hubungi kami lewat WhatsApp bantuan untuk mengaktifkannya kembali.',
    };
  }
  return null;
}
