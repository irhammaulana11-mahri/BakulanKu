import { PLAN_LABELS, TRIAL_DAYS } from '@bakulanku/shared';
import {
  ArrowRight, ArrowLeftRight, Banknote, Bell, Calculator, ChefHat, Check, ClipboardCheck, Link2, NotebookPen, Package,
  ReceiptText, Scale, Search, Store, Trophy, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Faq } from '@/components/info/faq';
import { InDevelopment } from '@/components/info/in-development';
import { FeatureShowcases } from '@/components/landing/feature-showcases';
import { InstalledAppEntry } from '@/components/landing/installed-app-entry';
import { LandingHeader } from '@/components/landing/landing-header';
import { MarketIllustration } from '@/components/landing/market-illustration';
import { PlanComparison } from '@/components/landing/plan-comparison';
import { PlanPrice } from '@/components/plan-price';
import { SiteFooter } from '@/components/site-footer';
import { SignUpByWhatsApp } from '@/components/support/support-contact';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { IN_DEVELOPMENT, PLAN_OFFERS } from '@/content/plans';
import { SIGNUP_STEPS } from '@/content/signup-steps';

// A static page with text and icons only: it must open fast on a weak signal (T08: LCP < 2.5 s).

const PROBLEMS: [problem: string, solution: string][] = [
  ['Pembeli antre menunggu pesanannya dihitung dan disiapkan.', 'Pembeli pesan dulu lewat link toko, datang saat barang siap diambil.'],
  ['Pesanan lewat chat mudah tercecer.', 'Semua pesanan terkumpul di satu daftar, lengkap dengan statusnya.'],
  ['Catatan di buku mudah hilang, untung bersih tidak ketahuan.', 'Penjualan dan pengeluaran tercatat di buku kas di HP Anda.'],
];


type Feature = [icon: LucideIcon, title: string, text: string];

// Only what works today (rule 16). Plan limits are said where they apply: Excel and the extra stalls are Juragan, payroll starts at Pedagang.
const FEATURE_GROUPS: { title: string; items: Feature[] }[] = [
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

const QUESTIONS: [string, ReactNode][] = [
  ['Apakah benar gratis?', `Paket ${PLAN_LABELS.pemula} gratis selamanya. Pedagang baru juga mendapat uji coba paket ${PLAN_LABELS.pedagang} selama ${TRIAL_DAYS} hari.`],
  ['Apa saja yang perlu disiapkan?', 'Cukup HP dengan WhatsApp, nama toko, dan lokasi tempat Anda berjualan.'],
  ['Apakah bisa dipakai untuk jualan langsung di lapak?', 'Bisa. Kasir mencatat penjualan tunai, QRIS milik Anda, atau bon, dan stok ikut berkurang.'],
  ['Apakah pembeli harus memasang aplikasi?', 'Tidak. Pembeli cukup membuka link toko Anda.'],
  ['Berapa lama sampai bisa dipakai?', 'Pendaftaran diperiksa admin paling lama 1 × 24 jam.'],
];

const STATS: [value: string, label: string, detail: string][] = [
  ['Rp 0', `Paket ${PLAN_LABELS.pemula} gratis`, 'Mulai jualan tanpa biaya langganan bulanan.'],
  [`${TRIAL_DAYS} hari`, `Uji coba ${PLAN_LABELS.pedagang}`, 'Coba fitur tanpa batas transaksi sebelum berlangganan.'],
  ['2 menit', 'Daftar lewat WhatsApp', 'Pembeli cukup buka link toko, tanpa pasang aplikasi.'],
  ['3 lapak', `Satu akun ${PLAN_LABELS.juragan}`, 'Pantau kas dan stok beberapa cabang sekaligus.'],
];

function SectionBand({
  id,
  title,
  subtitle,
  surface = 'default',
  children,
}: {
  id?: string;
  title: string;
  subtitle?: string;
  surface?: 'default' | 'card';
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={`scroll-mt-20 border-t py-14 md:py-20 lg:py-24 ${surface === 'card' ? 'bg-card' : 'bg-background'}`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
        <div className="mb-10 max-w-2xl md:mx-auto md:text-center lg:mb-14 lg:max-w-3xl">
          <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl lg:text-4xl">{title}</h2>
          {subtitle && <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">{subtitle}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}

export default function LandingPage() {
  return (
    <>
      <InstalledAppEntry />
      <LandingHeader />

      <main>
        <section className="overflow-hidden bg-background py-10 md:py-16 lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
            <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="lg:col-span-6">
                <p className="inline-block rounded-full bg-primary-soft px-3.5 py-1.5 text-xs font-bold text-primary-strong sm:text-sm">
                  Untuk lapak pasar, kelontong, warung &amp; jasa laundry
                </p>
                <h1 className="mt-4 text-balance text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-4xl lg:text-[2.75rem] xl:text-5xl">
                  Terima pesanan online,{' '}
                  <span className="text-primary-strong">uang lapak tercatat rapi</span>
                </h1>
                <p className="mt-4 max-w-xl text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
                  Pelanggan memesan lewat link toko Anda. Anda pastikan harganya, siapkan barangnya, dan penjualannya langsung masuk buku kas.
                </p>
                <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Button asChild size="lg" className="w-full sm:w-auto">
                    <Link href="/daftar">
                      Daftar Gratis
                      <ArrowRight aria-hidden className="size-4" />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="ghost"
                    size="lg"
                    className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
                  >
                    <Link href="/masuk" prefetch={false}>Sudah punya toko? Masuk</Link>
                  </Button>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  Paket {PLAN_LABELS.pemula} gratis selamanya · Verifikasi admin maksimal 1 × 24 jam
                </p>

                <form action="/cari" method="get" role="search" aria-label="Cari lapak" className="mt-7 max-w-xl space-y-2">
                  <label htmlFor="cari-lapak" className="block text-xs font-bold text-muted-foreground">
                    Pembeli? Cari lapak langganan Anda:
                  </label>
                  <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-1.5 shadow-card sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5">
                      <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                      <input
                        id="cari-lapak"
                        name="q"
                        type="search"
                        maxLength={60}
                        autoComplete="off"
                        placeholder="Nama lapak, lokasi, atau barang…"
                        className="min-h-12 w-full min-w-0 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-base"
                      />
                    </div>
                    <Button
                      type="submit"
                      size="lg"
                      variant="outline"
                      className="w-full shrink-0 border border-border bg-surface/70 text-foreground hover:bg-surface sm:w-auto"
                    >
                      Cari lapak
                    </Button>
                  </div>
                </form>
              </div>

              <div className="lg:col-span-6">
                <MarketIllustration />
              </div>
            </div>

            <ul className="mt-12 grid grid-cols-1 divide-y rounded-3xl border bg-card shadow-card sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:mt-16 lg:grid-cols-4">
              {STATS.map(([value, label, detail]) => (
                <li key={label} className="p-5 lg:p-6">
                  <p className="text-3xl font-extrabold tracking-tight tabular-nums text-primary-strong sm:text-4xl">
                    {value}
                  </p>
                  <p className="mt-1.5 font-bold text-foreground">{label}</p>
                  <p className="mt-1 text-sm leading-snug text-muted-foreground">{detail}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <SectionBand
          title="Masalah di lapak, dan jalan keluarnya"
          subtitle="Dibuat khusus untuk alur jualan lapak yang serba cepat dan harganya dinamis."
          surface="card"
        >
          <ul className="grid gap-5 md:grid-cols-3 lg:gap-6">
            {PROBLEMS.map(([problem, solution]) => (
              <li key={problem}>
                <Card className="flex h-full flex-col justify-between gap-5 rounded-3xl bg-surface p-6">
                  <div>
                    <span className="inline-block rounded-full bg-chip px-3 py-1 text-xs font-bold text-foreground">
                      Masalah
                    </span>
                    <p className="mt-3 text-base leading-relaxed text-muted-foreground">{problem}</p>
                  </div>
                  <div className="border-t pt-4">
                    <span className="inline-block rounded-full bg-success-soft px-3 py-1 text-xs font-bold text-success-strong">
                      Dengan BakulanKu
                    </span>
                    <p className="mt-3 text-base font-semibold leading-relaxed text-foreground">{solution}</p>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </SectionBand>

        <SectionBand
          id="cara-kerja"
          title="3 langkah mulai"
          subtitle="Tidak perlu alat tambahan. Cukup HP dengan WhatsApp yang sudah Anda pakai sehari-hari."
        >
          <ol className="grid gap-5 md:grid-cols-3 lg:gap-6">
            {SIGNUP_STEPS.map(([title, text], index) => (
              <li key={title}>
                <Card className="flex h-full gap-4 rounded-3xl p-6 md:flex-col">
                  <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-xl font-extrabold text-primary-foreground">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="text-lg font-extrabold">{title}</h3>
                    <p className="mt-2 leading-relaxed text-muted-foreground">{text}</p>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
        </SectionBand>

        <SectionBand
          id="fitur"
          title="Fitur"
          subtitle="Dari pesanan online sampai kasir, stok, dan catatan uang harian lapak Anda."
          surface="card"
        >
          <FeatureShowcases />

          <div className="space-y-8 border-t pt-12 lg:space-y-10 lg:pt-14">
            {FEATURE_GROUPS.map(({ title: groupTitle, items }, groupIndex) => (
              <div key={groupTitle}>
                <h3 className="mb-4 text-lg font-extrabold text-primary-strong lg:text-xl">{groupTitle}</h3>
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {items.map(([Icon, title, text], index) => (
                    <li key={title}>
                      <Card className="flex h-full gap-3.5 rounded-2xl bg-surface p-5 sm:flex-col">
                        <span
                          className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${
                            (groupIndex + index) % 2 === 0
                              ? 'bg-primary-soft text-primary-strong'
                              : 'bg-success-soft text-success-strong'
                          }`}
                        >
                          <Icon aria-hidden className="size-6" />
                        </span>
                        <div>
                          <h4 className="text-base font-bold">{title}</h4>
                          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
                        </div>
                      </Card>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </SectionBand>

        <SectionBand
          id="harga"
          title="Harga"
          subtitle={`Mulai gratis dengan paket ${PLAN_LABELS.pemula}, atau coba fitur ${PLAN_LABELS.pedagang} selama ${TRIAL_DAYS} hari.`}
        >
          {/* Phone: one card per plan. Tablet and wider: the plans side by side in one table (PlanComparison). */}
          <div className="grid gap-4 md:hidden">
            {PLAN_OFFERS.map(({ plan, points }) => {
              const featured = plan === 'pedagang';
              return (
                <Card
                  key={plan}
                  className={`flex h-full flex-col justify-between rounded-3xl p-6 ${
                    featured ? 'border-2 border-primary shadow-sm' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-xl font-extrabold">{PLAN_LABELS[plan]}</CardTitle>
                      {featured && (
                        <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary-strong">
                          Uji coba {TRIAL_DAYS} hari
                        </span>
                      )}
                    </div>
                    <PlanPrice plan={plan} className="mt-3" />
                    <ul className="mt-5 space-y-2.5">
                      {points.map((point) => (
                        <li key={point} className="flex items-start gap-2.5 text-sm">
                          <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success-strong" />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Button asChild variant={featured ? 'default' : 'outline'} className="mt-6 w-full">
                    <Link href="/daftar">{plan === 'pemula' ? 'Mulai Gratis' : 'Daftar Sekarang'}</Link>
                  </Button>
                </Card>
              );
            })}
          </div>
          <PlanComparison />
          {/* Features that are not available yet stay in their own block (rule 16). */}
          <div className="mt-6 lg:mt-8">
            <InDevelopment items={IN_DEVELOPMENT} />
          </div>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Harga masih bisa berubah sebelum peluncuran. Bayar langganan: transfer manual, dikonfirmasi admin.
          </p>
        </SectionBand>

        <SectionBand id="daftar" title="Daftarkan lapak Anda" surface="card">
          {/* Full width: the text on the left and the buttons on the right from a laptop up; stacked below that. */}
          <div className="grid items-center gap-6 rounded-3xl border bg-surface p-6 sm:p-10 lg:grid-cols-12 lg:gap-12 lg:p-14">
            <div className="space-y-4 lg:col-span-7">
              <p className="inline-block rounded-full bg-success-soft px-3.5 py-1 text-xs font-bold text-success-strong">
                Pendaftaran 2 menit
              </p>
              <h3 className="text-2xl font-extrabold tracking-tight lg:text-3xl">Siap rapikan pesanan dan buku kas lapak Anda?</h3>
              <p className="text-base leading-relaxed text-muted-foreground lg:text-lg">
                Isi data lapak, lalu masukkan kode verifikasi yang dikirim ke WhatsApp Anda. Admin memeriksa paling lama 1 × 24 jam.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:col-span-5 lg:flex-col lg:items-stretch">
              <Button asChild size="lg" className="w-full">
                <Link href="/daftar">Daftar Gratis</Link>
              </Button>
              <SignUpByWhatsApp className="w-full" />
            </div>
          </div>
        </SectionBand>

        <SectionBand id="tanya-jawab" title="Tanya jawab">
          <Faq items={QUESTIONS} wide />
        </SectionBand>
      </main>
      <SiteFooter />
    </>
  );
}
