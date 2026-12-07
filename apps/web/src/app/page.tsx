import { PLAN_LABELS, TRIAL_DAYS } from '@bakulanku/shared';
import {
  Bell, ClipboardList, Link2, MessageCircle, Package, Scale, Store, Wallet, type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Faq } from '@/components/info/faq';
import { SignUpFlow } from '@/components/signup/sign-up-flow';
import { SiteFooter } from '@/components/site-footer';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FACTS } from '@/content/facts';
import { PLAN_OFFERS } from '@/content/plans';
import { whatsAppUrl } from '@/lib/info';

// A static page with text and icons only: it must open fast on a weak signal (T08: LCP < 2.5 s).

const PROBLEMS: [problem: string, solution: string][] = [
  ['Pembeli antre menunggu pesanannya dihitung dan disiapkan.', 'Pembeli pesan dulu lewat link toko, datang saat barang siap diambil.'],
  ['Pesanan lewat chat mudah tercecer.', 'Semua pesanan terkumpul di satu daftar, lengkap dengan statusnya.'],
  ['Catatan di buku mudah hilang, untung bersih tidak ketahuan.', 'Penjualan dan pengeluaran tercatat di buku kas di HP Anda.'],
];

const STEPS: [title: string, text: string][] = [
  ['Daftar', 'Isi data lapak, lalu masukkan kode yang kami kirim ke WhatsApp Anda.'],
  ['Tunggu verifikasi', 'Admin memeriksa paling lama 1 × 24 jam. Kabarnya dikirim lewat WhatsApp.'],
  ['Bagikan link toko', 'Isi barang dagangan, lalu kirim link toko ke pelanggan.'],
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

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 border-t py-8">
      <h2 className="mb-4 text-2xl font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

export default function LandingPage() {
  const whatsApp = whatsAppUrl(FACTS.supportWhatsApp.value);
  return (
    <>
      <main className="mx-auto max-w-md px-4">
        <div className="py-10">
          <p className="flex items-center gap-2 text-lg font-extrabold text-primary-strong">
            <Store aria-hidden className="size-7" />
            BakulanKu
          </p>
          <h1 className="mt-4 text-3xl font-extrabold leading-tight">Terima pesanan pasar, uang lapak tercatat rapi</h1>
          <p className="mt-3 text-lg text-muted-foreground">
            Pelanggan memesan lewat link toko Anda. Anda pastikan harganya, siapkan barangnya, dan penjualannya masuk buku kas.
          </p>
          <Button asChild size="lg" className="mt-6 w-full">
            <a href="#daftar">Daftar Gratis</a>
          </Button>
          <Button asChild variant="ghost" className="mt-2 w-full">
            <Link href="/masuk" prefetch={false}>Sudah punya toko? Masuk</Link>
          </Button>
        </div>

        <Section title="Masalah di lapak, dan jalan keluarnya">
          <ul className="space-y-3">
            {PROBLEMS.map(([problem, solution]) => (
              <li key={problem}>
                <Card>
                  <p className="text-muted-foreground"><strong>Masalah:</strong> {problem}</p>
                  <p className="mt-2"><strong className="text-success">Dengan BakulanKu:</strong> {solution}</p>
                </Card>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="3 langkah mulai">
          <ol className="space-y-4">
            {STEPS.map(([title, text], index) => (
              <li key={title} className="flex gap-3">
                <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary font-extrabold text-primary-foreground">
                  {index + 1}
                </span>
                <div>
                  <h3 className="text-lg font-bold">{title}</h3>
                  <p className="text-muted-foreground">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        <Section title="Fitur">
          <ul className="space-y-4">
            {FEATURES.map(([Icon, title, text]) => (
              <li key={title} className="flex gap-3">
                <Icon aria-hidden className="mt-1 size-6 shrink-0 text-primary-strong" />
                <div>
                  <h3 className="text-lg font-bold">{title}</h3>
                  <p className="text-muted-foreground">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Harga">
          <div className="space-y-3">
            {PLAN_OFFERS.map(({ plan, price, period, points }) => (
              <Card key={plan}>
                <CardTitle>{PLAN_LABELS[plan]}</CardTitle>
                <p className="mt-1">
                  <span className="text-2xl font-extrabold tabular-nums">{price}</span> <span className="text-muted-foreground">{period}</span>
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-muted-foreground">
                  {points.map((point) => <li key={point}>{point}</li>)}
                </ul>
              </Card>
            ))}
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            Bayar tahunan: gratis 2 bulan. Harga masih bisa berubah sebelum peluncuran.
          </p>
        </Section>

        <Section id="daftar" title="Daftarkan lapak Anda">
          <SignUpFlow heading="h3" />
          {whatsApp && (
            <Button asChild variant="outline" className="mt-3 w-full">
              <a href={whatsApp} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden />
                Daftar lewat WhatsApp
              </a>
            </Button>
          )}
        </Section>

        <Section title="Tanya jawab">
          <Faq items={QUESTIONS} />
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}
