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

/** The refusals of `buat_transfer_stok` and `batalkan_transfer_stok`, which raise 'transfer_stok:<code>[:<product name>]'. */
function transferRefusal(code: string, detail: string | undefined): Refusal {
  const of = detail ? ` (${detail})` : '';
  const table: Record<string, Refusal> = {
    tidak_diizinkan: { status: 403, code: 'bukan_pemilik', message: 'Hanya pemilik kedua lapak yang bisa memindahkan stok di antaranya.' },
    tidak_ada: { status: 404, code: 'transfer_tidak_ada', message: 'Transfer tidak ditemukan.' },
    lapak_sama: { status: 400, code: 'lapak_sama', message: 'Lapak asal dan tujuan harus berbeda.' },
    beda_grup: { status: 400, code: 'beda_grup', message: 'Stok hanya bisa dipindah antar lapak dalam satu langganan.' },
    lapak_nonaktif: { status: 409, code: 'lapak_nonaktif', message: 'Salah satu lapak sedang tidak aktif.' },
    item_kosong: { status: 400, code: 'barang_kosong', message: 'Pilih paling sedikit satu barang, paling banyak 50.' },
    kunci_dipakai: { status: 409, code: 'kunci_dipakai', message: 'Permintaan ini sudah dipakai untuk transfer lain. Muat ulang lalu coba lagi.' },
    jumlah_tidak_valid: { status: 400, code: 'jumlah_tidak_valid', message: 'Jumlah harus lebih dari nol, paling banyak tiga angka desimal.' },
    produk_dobel: { status: 400, code: 'barang_dobel', message: 'Satu barang hanya boleh muncul sekali dalam satu transfer.' },
    produk_tidak_ada: { status: 404, code: 'produk_tidak_ada', message: 'Barang tidak ditemukan di lapak itu.' },
    produk_tak_dilacak: { status: 409, code: 'produk_tak_dilacak', message: `Stok barang${of} belum dicatat di salah satu lapak. Aktifkan catat stoknya dulu.` },
    satuan_beda: { status: 409, code: 'satuan_beda', message: `Satuan dasar barang${of} berbeda antar lapak, jadi tidak bisa dipindah.` },
    tembakau_beda: { status: 409, code: 'tembakau_beda', message: `Barang${of} rokok di satu lapak tapi bukan di lapak lain. Samakan kategorinya dulu.` },
    jumlah_bulat: { status: 400, code: 'jumlah_bulat', message: `Barang${of} dihitung per buah, jadi jumlahnya harus bulat.` },
    stok_kurang: { status: 409, code: 'stok_kurang', message: `Stok${of} di lapak asal tidak cukup.` },
    stok_tujuan_kurang: { status: 409, code: 'stok_tujuan_kurang', message: `Barang${of} sudah terpakai di lapak tujuan, jadi transfer ini tidak bisa dibatalkan.` },
    sudah_dibatalkan: { status: 409, code: 'sudah_dibatalkan', message: 'Transfer ini sudah dibatalkan.' },
    alasan_wajib: { status: 400, code: 'alasan_wajib', message: 'Tulis alasan pembatalan.' },
  };
  return table[code] ?? { status: 400, code: 'transfer_ditolak', message: 'Transfer stok ditolak.' };
}

/** The name of the constraint a database error broke, when it is one. */
export const constraintOf = (error: unknown): string | undefined => pgErrorOf(error)?.constraint;

export function refusalFor(error: unknown): Refusal | null {
  const pg = pgErrorOf(error);
  if (!pg) return null;
  if (pg.constraint && BY_CONSTRAINT[pg.constraint]) return BY_CONSTRAINT[pg.constraint]!;
  if (pg.message?.includes('not a tobacco unit')) {
    return { status: 400, code: 'satuan_tembakau', message: 'Rokok hanya boleh dijual per bungkus, slop, atau dus.' };
  }
  const transfer = /^transfer_stok:([a-z_]+)(?::(.*))?$/.exec(pg.message ?? '');
  if (transfer) return transferRefusal(transfer[1]!, transfer[2]);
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
