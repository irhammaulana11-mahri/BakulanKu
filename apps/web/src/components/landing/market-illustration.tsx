'use client';

import { Bell, CheckCircle2, Link2, MessageCircle, Scale, Store, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';

interface FlowStep {
  id: string;
  tab: string;
  badge: string;
  tone: 'primary' | 'success';
  title: string;
  subtitle: string;
  detailLabel: string;
  detailValue: string;
  amount: string;
  footerText: string;
}

const STEPS: FlowStep[] = [
  {
    id: 'pesan',
    tab: '1. Pesan',
    badge: 'Link toko',
    tone: 'primary',
    title: 'Bu Sari memesan lewat link',
    subtitle: 'bakulanku.id/lapak-pak-budi',
    detailLabel: 'Cabai Merah Keriting · 2 kg',
    detailValue: 'Boleh diganti bila habis',
    amount: 'Estimasi Rp 90.000',
    footerText: 'Pembeli memesan dari HP tanpa membuat akun',
  },
  {
    id: 'timbang',
    tab: '2. Timbang',
    badge: 'Konfirmasi harga',
    tone: 'primary',
    title: 'Anda timbang & pastikan harga',
    subtitle: 'Berat bersih setelah ditimbang: 2,1 kg',
    detailLabel: 'Harga final hari ini',
    detailValue: 'Total dikirim ke WhatsApp pembeli',
    amount: 'Rp 94.500',
    footerText: 'Harga barang timbang selalu sesuai kondisi pasar',
  },
  {
    id: 'kas',
    tab: '3. Siap & Kas',
    badge: 'Masuk buku kas',
    tone: 'success',
    title: 'Siap diambil · Kode 482',
    subtitle: 'Kabar & kode ambil terkirim ke WhatsApp',
    detailLabel: 'Bayar saat ambil',
    detailValue: 'Tercatat otomatis di buku kas',
    amount: '+Rp 94.500',
    footerText: 'Uang masuk lapak langsung rapi tanpa catat ulang',
  },
];

/**
 * Interactive 3-step micro-simulation for the landing hero.
 * Demonstrates BakulanKu's real order-to-bookkeeping flow using lightweight CSS transitions,
 * respecting prefers-reduced-motion and keeping LCP fast on mobile.
 */
export function MarketIllustration() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setActive((prev) => (prev + 1) % STEPS.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [paused]);

  const step = STEPS[active]!;

  return (
    <div
      role="region"
      aria-label="Simulasi alur lapak"
      className="relative mx-auto flex w-full max-w-lg flex-col lg:max-w-none"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      {/* Subtle warm backdrop glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-3 -z-10 rounded-3xl bg-primary-soft/45 blur-2xl"
      />

      <div className="flex flex-1 flex-col overflow-hidden rounded-3xl border bg-card shadow-card">
        {/* Mini App Header Bar */}
        <div className="flex items-center justify-between gap-2 border-b bg-surface/70 px-4 py-3 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="size-2 shrink-0 rounded-full bg-success-strong" aria-hidden />
            <span className="truncate font-bold text-foreground">Lapak Pak Budi</span>
            <span className="hidden truncate text-muted-foreground sm:inline">· bakulanku.id/lapak-pak-budi</span>
          </div>
          <span className="shrink-0 rounded-full bg-success-soft px-2.5 py-0.5 text-[11px] font-bold text-success-strong">
            Buka
          </span>
        </div>

        <div className="flex flex-1 flex-col justify-between p-4 sm:p-6">
          <div>
          {/* Step selector pills */}
          <div role="group" aria-label="Simulasi alur BakulanKu" className="grid grid-cols-3 gap-1.5 rounded-2xl bg-surface p-1.5">
            {STEPS.map((item, idx) => {
              const selected = idx === active;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setActive(idx)}
                  className={`relative min-h-12 cursor-pointer rounded-xl px-2 py-2 text-xs font-bold transition-all duration-200 sm:text-sm ${
                    selected
                      ? 'bg-card text-primary-strong shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {item.tab}
                  {selected && (
                    <span aria-hidden className="absolute inset-x-4 bottom-1.5 h-0.5 rounded-full bg-primary" />
                  )}
                </button>
              );
            })}
          </div>

        {/* Simulated live product card */}
        <div className="mt-4 rounded-2xl border bg-surface p-4 transition-all duration-300 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={`flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors duration-300 ${
                  step.tone === 'success'
                    ? 'bg-success-soft text-success-strong'
                    : 'bg-primary-soft text-primary-strong'
                }`}
              >
                {active === 0 && <Link2 aria-hidden className="size-5" />}
                {active === 1 && <Scale aria-hidden className="size-5" />}
                {active === 2 && <CheckCircle2 aria-hidden className="size-5" />}
              </span>
              <div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    step.tone === 'success'
                      ? 'bg-success-soft text-success-strong'
                      : 'bg-primary-soft text-primary-strong'
                  }`}
                >
                  <span
                    aria-hidden
                    className={`size-1.5 rounded-full motion-safe:animate-pulse ${
                      step.tone === 'success' ? 'bg-success-strong' : 'bg-primary-strong'
                    }`}
                  />
                  {step.badge}
                </span>
                <p className="mt-1 text-base font-extrabold leading-snug text-foreground sm:text-lg">
                  {step.title}
                </p>
              </div>
            </div>
          </div>

          <p className="mt-2 text-sm text-muted-foreground">{step.subtitle}</p>

          {/* Order / Ledger summary row */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3.5">
            <div>
              <p className="text-sm font-bold text-foreground">{step.detailLabel}</p>
              <p className="text-xs text-muted-foreground">{step.detailValue}</p>
            </div>
            <p
              className={`text-base font-extrabold tabular-nums sm:text-lg ${
                step.tone === 'success' ? 'text-success-strong' : 'text-primary-strong'
              }`}
            >
              {step.amount}
            </p>
          </div>

          {/* Step progress dots + helper */}
          <div className="mt-4 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              {active === 2 ? (
                <MessageCircle aria-hidden className="size-4 shrink-0 text-success-strong" />
              ) : (
                <Bell aria-hidden className="size-4 shrink-0 text-primary-strong" />
              )}
              <span>{step.footerText}</span>
            </span>
          </div>
        </div>
        </div>

        {/* Bottom reassurance bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <Store aria-hidden className="size-4 text-primary-strong" />
            Link toko langsung dari browser
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-success-strong">
            <Wallet aria-hidden className="size-4" />
            Bayar saat ambil
          </span>
        </div>
        </div>
      </div>
    </div>
  );
}
