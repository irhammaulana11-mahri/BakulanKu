import { Check, ChefHat, ClipboardCheck, Package, Shirt, Store, Wallet } from 'lucide-react';

interface ShowcaseCopy {
  eyebrow: string;
  title: string;
  description: string;
  bullets: string[];
}

const SHOWCASE_COPY: [ShowcaseCopy, ShowcaseCopy, ShowcaseCopy] = [
  {
    eyebrow: 'Pesanan & harga',
    title: 'Pembeli pesan dari link, Anda pastikan harga sebelum dibayar',
    description:
      'Cocok untuk barang timbang yang harganya berubah tiap hari. Pembeli tidak perlu pasang aplikasi, cukup buka link toko dan tunggu kabar di WhatsApp.',
    bullets: [
      'Link toko langsung aktif di browser HP pembeli',
      'Sesuaikan berat atau tawarkan barang pengganti',
      'Kode ambil otomatis dikirim lewat WhatsApp',
    ],
  },
  {
    eyebrow: 'Kasir & buku kas',
    title: 'Jualan di lapak langsung masuk buku kas, untung rugi jelas',
    description:
      'Catat penjualan tunai, QRIS milik Anda, atau bon pelanggan dalam satu layar Kasir. Pengeluaran kulakan dan tutup shift kasir langsung terhitung rapi.',
    bullets: [
      'Terima tunai, QRIS milik Anda, atau catat bon',
      'Laporan uang masuk, uang keluar, dan untung rugi',
      'Tutup shift kasir dengan hitungan uang di laci',
    ],
  },
  {
    eyebrow: 'Semua jenis usaha',
    title: 'Dari lapak pasar, warung makan, hingga jasa laundry',
    description:
      'Atur barang timbang, satuan, kemasan, resep bahan baku, sampai layanan jasa laundry dengan durasi, jumlah potong, dan estimasi selesai.',
    bullets: [
      'Kelontong & pasar: multi-satuan, harga grosir, dan stok opname',
      'Kuliner: menu terjual otomatis memotong stok bahan baku',
      'Jasa laundry: catat durasi, jumlah potong, dan estimasi selesai',
    ],
  },
];

function ShowcaseText({ copy }: { copy: ShowcaseCopy }) {
  return (
    <div className="space-y-4">
      <span className="inline-block rounded-full bg-primary-soft px-3.5 py-1 text-xs font-bold text-primary-strong">
        {copy.eyebrow}
      </span>
      <p className="text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-3xl">
        {copy.title}
      </p>
      <p className="text-base leading-relaxed text-muted-foreground">{copy.description}</p>
      <div className="space-y-2.5 pt-1">
        {copy.bullets.map((bullet) => (
          <div key={bullet} className="flex items-start gap-2.5 text-sm font-medium text-foreground sm:text-base">
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-strong">
              <Check aria-hidden className="size-3.5" />
            </span>
            <span>{bullet}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Alternating text-and-mockup feature rows inspired by clean SaaS landing layouts,
 * built strictly with BakulanKu semantic tokens and lightweight markup for fast mobile LCP.
 */
export function FeatureShowcases() {
  return (
    <div className="mb-12 space-y-12 lg:mb-16 lg:space-y-16">
      {/* Row 1: Text left, order confirmation mockup right */}
      <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-6">
          <ShowcaseText copy={SHOWCASE_COPY[0]} />
        </div>
        <div className="lg:col-span-6">
          <div className="rounded-3xl border bg-surface p-5 shadow-card sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                  <ClipboardCheck aria-hidden className="size-5" />
                </span>
                <div>
                  <p className="text-sm font-extrabold text-foreground">Pesanan #BK-204</p>
                  <p className="text-xs text-muted-foreground">Bu Ani · Ambil jam 09.00</p>
                </div>
              </div>
              <span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success-strong">
                Siap diambil
              </span>
            </div>
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-3.5">
                <div>
                  <p className="text-sm font-bold text-foreground">Ikan Nila Segar</p>
                  <p className="text-xs text-muted-foreground">Ditimbang: 1,65 kg × Rp 40.000</p>
                </div>
                <p className="text-base font-extrabold tabular-nums text-foreground">Rp 66.000</p>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-3.5">
                <div>
                  <p className="text-sm font-bold text-foreground">Bawang Merah</p>
                  <p className="text-xs text-muted-foreground">Ditimbang: 0,5 kg × Rp 36.000</p>
                </div>
                <p className="text-base font-extrabold tabular-nums text-foreground">Rp 18.000</p>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between rounded-2xl bg-primary-soft px-4 py-3">
              <span className="text-sm font-bold text-primary-strong">Total harga final</span>
              <span className="text-lg font-extrabold tabular-nums text-primary-strong">Rp 84.000</span>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Cash ledger mockup left, text right */}
      <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="lg:order-2 lg:col-span-6">
          <ShowcaseText copy={SHOWCASE_COPY[1]} />
        </div>
        <div className="lg:order-1 lg:col-span-6">
          <div className="rounded-3xl border bg-surface p-5 shadow-card sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-success-soft text-success-strong">
                  <Wallet aria-hidden className="size-5" />
                </span>
                <div>
                  <p className="text-sm font-extrabold text-foreground">Ringkasan Buku Kas</p>
                  <p className="text-xs text-muted-foreground">Hari ini · Semua transaksi lapak</p>
                </div>
              </div>
              <span className="rounded-full bg-chip px-2.5 py-1 text-xs font-bold text-foreground">
                Kasir + Online
              </span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-xs font-semibold text-muted-foreground">Uang masuk</p>
                <p className="mt-1 text-2xl font-extrabold tabular-nums text-success-strong">Rp 1.480.000</p>
                <p className="mt-1 text-xs text-muted-foreground">18 transaksi selesai</p>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-xs font-semibold text-muted-foreground">Uang keluar</p>
                <p className="mt-1 text-2xl font-extrabold tabular-nums text-primary-strong">Rp 620.000</p>
                <p className="mt-1 text-xs text-muted-foreground">Kulakan &amp; operasional</p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-2xl border bg-card px-4 py-3.5">
              <div>
                <p className="text-xs font-semibold text-muted-foreground">Selisih bersih hari ini</p>
                <p className="text-sm font-bold text-foreground">Langsung masuk laporan untung rugi</p>
              </div>
              <p className="text-xl font-extrabold tabular-nums text-success-strong">+Rp 860.000</p>
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Text left, multi-business & laundry mockup right */}
      <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-6">
          <ShowcaseText copy={SHOWCASE_COPY[2]} />
        </div>
        <div className="lg:col-span-6">
          <div className="rounded-3xl border bg-surface p-5 shadow-card sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                  <Store aria-hidden className="size-5" />
                </span>
                <div>
                  <p className="text-sm font-extrabold text-foreground">Ragam Usaha di BakulanKu</p>
                  <p className="text-xs text-muted-foreground">Barang dagangan hingga layanan jasa</p>
                </div>
              </div>
            </div>
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                    <Package aria-hidden className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-foreground">Kelontong &amp; Pasar</p>
                    <p className="text-xs text-muted-foreground">Timbang, eceran, renteng, hingga harga grosir</p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-chip px-2.5 py-1 text-xs font-bold text-foreground">
                  Multi-satuan
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                    <ChefHat aria-hidden className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-foreground">Warung &amp; Kuliner</p>
                    <p className="text-xs text-muted-foreground">Menu terjual memotong stok bahan baku</p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-chip px-2.5 py-1 text-xs font-bold text-foreground">
                  Resep &amp; HPP
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success-strong">
                    <Shirt aria-hidden className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-foreground">Jasa Laundry</p>
                    <p className="text-xs text-muted-foreground">Durasi 3 hari · 14 potong · Estimasi selesai Kam 17.00</p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success-strong">
                  Jasa
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
