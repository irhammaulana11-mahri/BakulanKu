import { PLAN_LABELS, TRIAL_DAYS } from '@bakulanku/shared';
import {
  ArrowRight, Bell, Check, ClipboardList, Link2, Package, Scale, ShieldCheck, Smartphone, Wallet, type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandIcon, BrandLogo } from '@/components/brand-logo';
import { Faq } from '@/components/info/faq';
import { InDevelopment } from '@/components/info/in-development';
import { InstalledAppEntry } from '@/components/landing/installed-app-entry';
import { MarketIllustration } from '@/components/landing/market-illustration';
import { PlanComparison } from '@/components/landing/plan-comparison';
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


const FEATURES: [icon: LucideIcon, title: string, text: string][] = [
  [Link2, 'Link toko sendiri', 'Pelanggan memesan dari HP tanpa membuat akun.'],
  [Scale, 'Konfirmasi harga final', 'Sesuaikan berat dan harga hari ini sebelum pembeli membayar.'],
  [Bell, 'Kabar lewat WhatsApp', 'Pembeli diberi tahu saat pesanan siap, lengkap dengan kode ambil.'],
  [ClipboardList, 'Bayar saat ambil', 'Tidak perlu alat tambahan untuk mulai.'],
  [Package, 'Barang dan stok', 'Barang timbang, satuan, dan kemasan dalam satu daftar.'],
  [Wallet, 'Buku kas', 'Uang masuk dan uang keluar lapak tercatat rapi.'],
];

const QUESTIONS: [string, ReactNode][] = [
  ['Apakah benar gratis?', `Paket ${PLAN_LABELS.pemula} gratis selamanya. Pedagang baru juga mendapat uji coba paket ${PLAN_LABELS.pedagang} selama ${TRIAL_DAYS} hari.`],
  ['Apa saja yang perlu disiapkan?', 'Cukup HP dengan WhatsApp, nama toko, dan nama pasar tempat Anda berjualan.'],
  ['Apakah pembeli harus memasang aplikasi?', 'Tidak. Pembeli cukup membuka link toko Anda.'],
  ['Berapa lama sampai bisa dipakai?', 'Pendaftaran diperiksa admin paling lama 1 × 24 jam.'],
];

const HIGHLIGHTS: [icon: LucideIcon, title: string, text: string][] = [
  [Wallet, `Paket ${PLAN_LABELS.pemula} gratis`, 'Mulai jualan tanpa biaya langganan bulanan.'],
  [Smartphone, 'Pembeli tanpa aplikasi', 'Pelanggan cukup buka link toko dari WhatsApp.'],
  [ShieldCheck, 'Verifikasi cepat', 'Pendaftaran diperiksa admin maksimal 1 × 24 jam.'],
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
      className={`scroll-mt-20 border-t py-12 md:py-16 lg:py-24 ${surface === 'card' ? 'bg-card' : 'bg-background'}`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
        <div className="mb-8 max-w-2xl md:mx-auto md:text-center lg:mb-12 lg:max-w-3xl">
          <h2 className="text-2xl font-extrabold md:text-3xl lg:text-4xl">{title}</h2>
          {subtitle && <p className="mt-2 text-muted-foreground">{subtitle}</p>}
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
      <header className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6 lg:px-10">
          <Link
            href="/"
            aria-label="BakulanKu — Beranda"
            className="flex min-h-12 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <BrandLogo />
          </Link>
          <nav aria-label="Navigasi utama" className="hidden items-center gap-5 text-sm font-semibold text-muted-foreground md:flex">
            <a href="#cara-kerja" className="inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground">Cara kerja</a>
            <a href="#fitur" className="inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground">Fitur</a>
            <a href="#harga" className="inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground">Harga</a>
            <a href="#tanya-jawab" className="inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground">Tanya jawab</a>
            <Link href="/lacak" className="inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground">Lacak pesanan</Link>
            <Link href="/bantuan" className="inline-flex min-h-12 min-w-12 items-center justify-center transition-colors hover:text-foreground">Bantuan</Link>
          </nav>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost">
              <Link href="/masuk" prefetch={false}>Masuk</Link>
            </Button>
            <Button asChild className="hidden sm:inline-flex">
              <Link href="/daftar">Daftar Gratis</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        <section className="overflow-hidden bg-background py-10 md:py-16 lg:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
            <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="lg:col-span-6">
                <p className="inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1 text-sm font-bold text-primary-strong shadow-xs">
                  <BrandIcon size={18} />
                  Untuk lapak pasar di Indonesia
                </p>
                <h1 className="mt-4 text-balance text-3xl font-extrabold leading-[1.12] tracking-tight sm:text-4xl lg:text-[2.75rem] xl:text-5xl">
                  Terima pesanan pasar,{' '}
                  <span className="text-primary-strong">uang lapak tercatat rapi</span>
                </h1>
                <p className="mt-4 max-w-xl text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
                  Pelanggan memesan lewat link toko Anda. Anda pastikan harganya, siapkan barangnya, dan penjualannya langsung masuk buku kas.
                </p>
                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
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
                  Paket {PLAN_LABELS.pemula} gratis selamanya · Pembeli cukup buka link toko
                </p>
              </div>

              <div className="lg:col-span-6">
                <MarketIllustration />
              </div>
            </div>

            <ul className="mt-10 grid grid-cols-1 divide-y rounded-2xl border bg-card shadow-card sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:mt-14">
              {HIGHLIGHTS.map(([Icon, title, text]) => (
                <li key={title} className="flex items-start gap-3.5 p-4 lg:p-5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <div>
                    <p className="font-bold text-foreground">{title}</p>
                    <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <SectionBand
          title="Masalah di lapak, dan jalan keluarnya"
          subtitle="Dibuat khusus untuk alur jualan pasar yang serba cepat dan harganya dinamis."
          surface="card"
        >
          <ul className="grid gap-4 md:grid-cols-3 lg:gap-6">
            {PROBLEMS.map(([problem, solution]) => (
              <li key={problem}>
                <Card className="flex h-full flex-col justify-between gap-4 rounded-2xl bg-surface p-5">
                  <div>
                    <span className="inline-block rounded-full bg-chip px-2.5 py-0.5 text-xs font-bold text-foreground">
                      Masalah
                    </span>
                    <p className="mt-2 text-muted-foreground">{problem}</p>
                  </div>
                  <div className="border-t pt-3">
                    <span className="inline-block rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-bold text-success-strong">
                      Dengan BakulanKu
                    </span>
                    <p className="mt-2 font-medium">{solution}</p>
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
          <ol className="grid gap-4 md:grid-cols-3 lg:gap-6">
            {SIGNUP_STEPS.map(([title, text], index) => (
              <li key={title}>
                <Card className="flex h-full gap-4 rounded-2xl p-5 md:flex-col">
                  <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-lg font-extrabold text-primary-foreground">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="text-lg font-bold">{title}</h3>
                    <p className="mt-1.5 text-muted-foreground">{text}</p>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
        </SectionBand>

        <SectionBand
          id="fitur"
          title="Fitur"
          subtitle="Semua yang dibutuhkan untuk merapikan pesanan dan catatan kas harian lapak Anda."
          surface="card"
        >
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
            {FEATURES.map(([Icon, title, text], index) => (
              <li key={title}>
                <Card className="flex h-full flex-col gap-3 rounded-2xl bg-surface p-5 transition-all duration-150 hover:border-primary/40 hover:shadow-sm">
                  <span
                    className={`flex size-11 items-center justify-center rounded-xl ${
                      index % 2 === 0
                        ? 'bg-primary-soft text-primary-strong'
                        : 'bg-success-soft text-success-strong'
                    }`}
                  >
                    <Icon aria-hidden className="size-6" />
                  </span>
                  <div>
                    <h3 className="text-lg font-bold">{title}</h3>
                    <p className="mt-1 text-muted-foreground">{text}</p>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </SectionBand>

        <SectionBand
          id="harga"
          title="Harga"
          subtitle={`Mulai gratis dengan paket ${PLAN_LABELS.pemula}, atau coba fitur ${PLAN_LABELS.pedagang} selama ${TRIAL_DAYS} hari.`}
        >
          {/* Phone: one card per plan. Tablet and wider: the plans side by side in one table (PlanComparison). */}
          <div className="grid gap-4 md:hidden">
            {PLAN_OFFERS.map(({ plan, price, period, points }) => {
              const featured = plan === 'pedagang';
              return (
                <Card
                  key={plan}
                  className={`flex h-full flex-col justify-between rounded-2xl p-5 ${
                    featured ? 'border-2 border-primary shadow-sm' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle>{PLAN_LABELS[plan]}</CardTitle>
                      {featured && (
                        <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-bold text-primary-strong">
                          Uji coba {TRIAL_DAYS} hari
                        </span>
                      )}
                    </div>
                    <p className="mt-2">
                      <span className="text-2xl font-extrabold tabular-nums">{price}</span>{' '}
                      <span className="text-muted-foreground">{period}</span>
                    </p>
                    <ul className="mt-4 space-y-2">
                      {points.map((point) => (
                        <li key={point} className="flex items-start gap-2 text-sm">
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
          <div className="grid items-center gap-6 rounded-2xl border bg-surface p-6 sm:p-8 lg:grid-cols-12 lg:gap-12 lg:p-12">
            <div className="space-y-4 lg:col-span-7">
              <p className="inline-block rounded-full bg-success-soft px-3 py-1 text-xs font-bold text-success-strong">
                Pendaftaran 2 menit
              </p>
              <h3 className="text-xl font-extrabold lg:text-3xl">Siap rapikan pesanan dan buku kas lapak Anda?</h3>
              <p className="text-muted-foreground lg:text-lg">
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
