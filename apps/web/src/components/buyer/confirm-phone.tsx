'use client';

import { ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { api, errorMessage, type ResponseOf } from '@/lib/api';

/** The proof that the number is the buyer's: the link only reached whoever holds the WhatsApp of that number. */
export function ConfirmPhone({ orderId, orderToken, onDone }: { orderId: string; orderToken?: string; onDone: (order: ResponseOf<'getOrder'>) => void }) {
  // Only the link in the WhatsApp message carries it (#c=…): that is what proves the number is the buyer's.
  const [confirmToken, setConfirmToken] = useState<string | null>(null);
  useEffect(() => setConfirmToken(new URLSearchParams(window.location.hash.slice(1)).get('c')), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function confirm() {
    setBusy(true);
    setError('');
    try {
      onDone(await api.request('confirmPhone', { params: { orderId }, body: { confirmToken: confirmToken ?? '' }, ...(orderToken ? { orderToken } : {}) }));
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setBusy(false);
  }
  return (
    <section
      className="space-y-4 rounded-2xl border border-primary/40 bg-card p-5 shadow-card"
      aria-label="Konfirmasi pesanan"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
        >
          <ShieldCheck className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-foreground">Konfirmasi pesanan Anda</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Tekan tombol di bawah supaya pedagang memproses pesanan ini. Tanpa konfirmasi, pesanan batal sendiri dalam 60 menit.
          </p>
        </div>
      </div>

      {confirmToken ? (
        <Button type="button" size="lg" loading={busy} onClick={() => void confirm()} className="w-full">
          Ya, ini pesanan saya
        </Button>
      ) : (
        <p className="rounded-xl border border-border bg-surface p-3.5 text-sm font-semibold leading-relaxed text-foreground">
          Buka link pesanan dari pesan WhatsApp yang kami kirim ke nomor Anda, lalu tekan tombol konfirmasi di sana.
        </p>
      )}

      <FormError message={error || undefined} />
    </section>
  );
}
