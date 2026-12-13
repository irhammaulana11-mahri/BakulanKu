'use client';

import { Send, ShieldCheck } from 'lucide-react';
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
  // The message may not have arrived (the gateway was down, the phone was off): it can be asked for again, a minute apart.
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState('');
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);
  async function resend() {
    setResending(true);
    setError('');
    setResent('');
    try {
      const result = await api.request('resendConfirmation', { params: { orderId }, ...(orderToken ? { orderToken } : {}) });
      setResent(result.remaining > 0 ? 'Pesan dikirim ulang. Cek WhatsApp Anda.' : 'Pesan dikirim ulang. Ini permintaan terakhir, cek WhatsApp Anda.');
      setWait(result.resendAfterSeconds);
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setResending(false);
  }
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

      <div className="space-y-2 border-t pt-3">
        <p className="text-sm text-muted-foreground">Pesan dari kami belum masuk ke WhatsApp Anda?</p>
        <Button type="button" variant="outline" loading={resending} disabled={wait > 0} onClick={() => void resend()} className="w-full gap-1.5">
          <Send aria-hidden className="size-4" />
          {wait > 0 ? `Kirim ulang pesan (${wait} detik)` : 'Kirim ulang pesan ke WhatsApp'}
        </Button>
        {resent && <p role="status" className="text-sm font-semibold text-success-strong">{resent}</p>}
      </div>

      <FormError message={error || undefined} />
    </section>
  );
}
