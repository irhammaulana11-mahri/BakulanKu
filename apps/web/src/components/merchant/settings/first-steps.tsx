'use client';

import {
  CheckCircle2,
  ChevronRight,
  CircleCheck,
  Lightbulb,
  PackagePlus,
  Rocket,
  Share2,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';
import { ShareLink } from './share-link';

export const FIRST_ITEMS = 5;

/** How many of the first five items are in; null while unknown, so nothing is claimed. */
function useFirstItems(): number | null {
  const { store, access } = useMerchantStore();
  const first = useLoad((signal) => api.request('listProducts', {
    params: { storeId: store.storeId }, query: { limit: FIRST_ITEMS }, signal,
  }), access.canEditProducts ? store.storeId : null);
  return first.data ? first.data.items.length : null;
}

/** On the order board until the stall has its first five items. */
export function FirstStepsBanner() {
  const items = useFirstItems();
  if (items === null || items >= FIRST_ITEMS) return null;
  return (
    <Link
      href="/pedagang/mulai"
      className="flex min-h-16 items-center gap-3 rounded-2xl border border-primary/20 bg-primary-soft p-4 text-primary-strong shadow-xs transition-colors hover:bg-primary-soft/80 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-card text-primary-strong shadow-xs">
        <Rocket aria-hidden className="size-5" />
      </span>
      <span className="flex-1">
        <span className="block font-extrabold">Siapkan lapak Anda</span>
        <span className="text-sm">{items} dari {FIRST_ITEMS} barang pertama sudah diisi</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0" />
    </Link>
  );
}

function StepCard({
  stepNumber,
  done,
  title,
  icon: Icon,
  children,
}: {
  stepNumber: number;
  done: boolean;
  title: string;
  icon: typeof PackagePlus;
  children: ReactNode;
}) {
  return (
    <li className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          {done ? (
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success-strong">
              <CircleCheck aria-hidden className="size-5" />
            </span>
          ) : (
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-sm font-extrabold text-primary-strong">
              {stepNumber}
            </span>
          )}
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold sm:text-lg">
              <Icon aria-hidden className="size-4 text-primary-strong" />
              <span>{title}</span>
            </h2>
          </div>
        </div>
        <Badge tone={done ? 'success' : 'warning'}>
          {done ? 'Selesai' : 'Langkah berikutnya'}
        </Badge>
      </div>
      <div className="mt-3.5 space-y-3 pl-0 sm:pl-13">{children}</div>
    </li>
  );
}

export function FirstSteps() {
  const { store, access } = useMerchantStore();
  const items = useFirstItems();
  const filledCount = items !== null ? Math.min(items, FIRST_ITEMS) : 0;
  const productsDone = items !== null && items >= FIRST_ITEMS;
  const completedSteps = (productsDone ? 1 : 0) + 1; // Step 2 (Cara bayar) is ready by default
  const progressPct = Math.round(((filledCount / FIRST_ITEMS) * 50) + 50);

  return (
    <main className="w-full space-y-6 pb-24 lg:pb-4">
      <PageHeader
        title="Panduan mulai"
        subtitle={`Langkah awal menyiapkan profil, barang, dan link toko ${store.name}.`}
      />

      {/* Setup Progress Card */}
      <section aria-label="Progres persiapan lapak" className="rounded-2xl border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
              <Rocket aria-hidden className="size-5" />
            </span>
            <div>
              <h2 className="text-base font-extrabold sm:text-lg">Persiapan Lapak Anda</h2>
              <p className="text-xs text-muted-foreground sm:text-sm">
                {completedSteps} dari 3 langkah siap · {filledCount} dari {FIRST_ITEMS} barang pertama terisi
              </p>
            </div>
          </div>
          <Badge tone={productsDone ? 'success' : 'warning'}>
            {productsDone ? 'Siap berjualan' : 'Lengkapi katalog'}
          </Badge>
        </div>

        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-surface">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </section>

      {/* 2-Column Onboarding Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <ol className="space-y-4 lg:col-span-7">
          <StepCard stepNumber={1} done={productsDone} title="Isi 5 barang pertama" icon={PackagePlus}>
            <p className="text-sm text-muted-foreground">
              Tambahkan barang dagangan utama Anda agar pelanggan bisa langsung memilih saat membuka link toko.
            </p>
            {items !== null && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-muted-foreground">Progres katalog awal</span>
                  <span className="tabular-nums text-foreground">{filledCount} / {FIRST_ITEMS} barang</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full bg-success transition-all duration-300"
                    style={{ width: `${Math.round((filledCount / FIRST_ITEMS) * 100)}%` }}
                  />
                </div>
              </div>
            )}
            {access.canEditProducts && (
              <div className="pt-1">
                <Button asChild>
                  <Link href="/pedagang/produk/baru">Tambah barang</Link>
                </Button>
              </div>
            )}
          </StepCard>

          <StepCard stepNumber={2} done title="Cara bayar" icon={Wallet}>
            <p className="text-sm text-muted-foreground">
              Pembeli membayar saat mengambil pesanan di lapak (tunai atau QRIS milik Anda). Tidak perlu pengaturan rumit untuk mulai.
            </p>
            <div className="pt-1">
              <Link
                href="/pedagang/lainnya"
                className="inline-flex min-h-10 items-center text-sm font-bold text-primary-strong underline-offset-4 hover:underline"
              >
                Atur QRIS &amp; rekening di Pengaturan →
              </Link>
            </div>
          </StepCard>

          <StepCard stepNumber={3} done={false} title="Bagikan link toko ke pembeli" icon={Share2}>
            <p className="text-sm text-muted-foreground">
              Kirim link toko Anda lewat grup WhatsApp pelanggan atau status WhatsApp agar pesanan mulai masuk.
            </p>
          </StepCard>
        </ol>

        <aside className="space-y-4 lg:col-span-5">
          <section aria-labelledby="share-store-card" className="rounded-2xl border bg-card p-5 shadow-card">
            <h2 id="share-store-card" className="text-base font-extrabold sm:text-lg">Bagikan Link Toko</h2>
            <p className="mt-1 mb-4 text-xs text-muted-foreground">
              Pembeli cukup membuka link ini dari browser tanpa memasang aplikasi.
            </p>
            <ShareLink />
          </section>

          <section aria-labelledby="tips-mulai" className="rounded-2xl border bg-card p-5 shadow-card">
            <div className="flex items-center gap-2">
              <Lightbulb aria-hidden className="size-4 text-primary-strong" />
              <h2 id="tips-mulai" className="text-base font-extrabold">Tips Mulai Cepat</h2>
            </div>
            <ul className="mt-3 space-y-2.5 text-sm text-muted-foreground">
              <li className="flex items-start gap-2">
                <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-success-strong" />
                <span>Mulai dari 5 barang yang paling sering dicari pelanggan tetap.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-success-strong" />
                <span>Perbarui harga harian setiap pagi lewat menu <strong>Harga hari ini</strong>.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-success-strong" />
                <span>Catat pengeluaran lapak di menu <strong>Kas</strong> agar untung bersih terlihat jelas.</span>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </main>
  );
}
