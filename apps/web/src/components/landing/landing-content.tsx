import { PLAN_LABELS, TRIAL_DAYS } from '@bakulanku/shared';
import { ArrowLeftRight, Banknote, Bell, Calculator, ChefHat, ClipboardCheck, Link2, NotebookPen, Package, ReceiptText, Scale, Store, Trophy, Users, Wallet, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export const PROBLEMS: [problem: string, solution: string][] = [
  ['Pembeli antre menunggu pesanannya dihitung dan disiapkan.', 'Pembeli pesan dulu lewat link toko, datang saat barang siap diambil.'],
  ['Pesanan lewat chat mudah tercecer.', 'Semua pesanan terkumpul di satu daftar, lengkap dengan statusnya.'],
  ['Catatan di buku mudah hilang, untung bersih tidak ketahuan.', 'Penjualan dan pengeluaran tercatat di buku kas di HP Anda.'],
];


type Feature = [icon: LucideIcon, title: string, text: string];

// Only what works today (rule 16). Plan limits are said where they apply: Excel and the extra stalls are Juragan, payroll starts at Pedagang.
export const FEATURE_GROUPS: { title: string; items: Feature[] }[] = [
  {
    title: 'Pesanan online',
    items: [
      [Link2, 'Link toko sendiri', 'Pelanggan memesan dari HP tanpa membuat akun.'],
      [Scale, 'Konfirmasi harga final', 'Sesuaikan berat dan harga hari ini sebelum pembeli membayar.'],
      [Bell, 'Kabar lewat WhatsApp', 'Pembeli diberi tahu saat pesanan siap, lengkap dengan kode ambil.'],
      [ClipboardCheck, 'Bayar saat ambil atau di muka', 'Bayar di muka lewat QRIS atau transfer ke Anda, dengan bukti bayar yang Anda cek. Tanpa biaya admin.'],
    ],
  },
  {
    title: 'Kasir dan uang',
    items: [
      [Calculator, 'Kasir di lapak', 'Catat penjualan langsung: tunai, QRIS milik Anda, atau bon.'],
      [Wallet, 'Buku kas dan untung rugi', 'Uang masuk dan keluar tercatat rapi, lengkap dengan laporan untung rugi. Unduh Excel di paket Juragan.'],
      [NotebookPen, 'Bon pelanggan', 'Catat utang pelanggan dan kirim pengingat lewat WhatsApp.'],
      [Banknote, 'Tutup shift kasir', 'Hitung uang di laci, lihat selisihnya atas nama kasir.'],
    ],
  },
  {
    title: 'Stok dan modal',
    items: [
      [Package, 'Barang dan stok', 'Barang timbang, satuan, dan kemasan dalam satu daftar.'],
      [ReceiptText, 'Kulakan dan modal', 'Catat belanja stok. Modal rata-rata dihitung sendiri, dan stok opname mencocokkan stok di rak.'],
      [ChefHat, 'Resep dan bahan baku', 'Untuk makanan dan minuman: satu menu terjual, stok bahannya ikut berkurang.'],
      [Trophy, 'Barang terlaris', 'Lihat barang apa yang paling laku dan paling menguntungkan.'],
    ],
  },
  {
    title: 'Tim dan banyak lapak',
    items: [
      [Users, 'Karyawan dan absensi', 'Atur izin karyawan. Catat kehadiran, lalu hitung gaji harian, mingguan, bulanan, atau bagi hasil. Mulai paket Pedagang.'],
      [Store, 'Sampai 3 lapak', 'Satu langganan Juragan untuk tiga lapak, dengan laporan kas gabungan.'],
      [ArrowLeftRight, 'Pindah stok antar lapak', 'Pindahkan stok dari satu lapak ke lapak Anda yang lain, tercatat rapi. Paket Juragan.'],
    ],
  },
];

export const QUESTIONS: [string, ReactNode][] = [
  ['Apakah benar gratis?', `Paket ${PLAN_LABELS.pemula} gratis selamanya. Pedagang baru juga mendapat uji coba paket ${PLAN_LABELS.pedagang} selama ${TRIAL_DAYS} hari.`],
  ['Apa saja yang perlu disiapkan?', 'Cukup HP dengan WhatsApp, nama toko, dan lokasi tempat Anda berjualan.'],
  ['Apakah bisa dipakai untuk jualan langsung di lapak?', 'Bisa. Kasir mencatat penjualan tunai, QRIS milik Anda, atau bon, dan stok ikut berkurang.'],
  ['Apakah pembeli harus memasang aplikasi?', 'Tidak. Pembeli cukup membuka link toko Anda.'],
  ['Berapa lama sampai bisa dipakai?', 'Pendaftaran diperiksa admin paling lama 1 × 24 jam.'],
];

export const STATS: [value: string, label: string, detail: string][] = [
  ['Rp 0', `Paket ${PLAN_LABELS.pemula} gratis`, 'Mulai jualan tanpa biaya langganan bulanan.'],
  [`${TRIAL_DAYS} hari`, `Uji coba ${PLAN_LABELS.pedagang}`, 'Coba fitur tanpa batas transaksi sebelum berlangganan.'],
  ['2 menit', 'Daftar lewat WhatsApp', 'Pembeli cukup buka link toko, tanpa pasang aplikasi.'],
  ['3 lapak', `Satu akun ${PLAN_LABELS.juragan}`, 'Pantau kas dan stok beberapa cabang sekaligus.'],
];
