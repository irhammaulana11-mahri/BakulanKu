'use client';

import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { api, errorMessage, type ResponseOf } from '@/lib/api';

/** The proof that the number is the buyer's: the link only reached whoever holds the WhatsApp of that number. */
export function ConfirmPhone({ orderId, orderToken, onDone }: { orderId: string; orderToken?: string; onDone: (order: ResponseOf<'getOrder'>) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function confirm() {
    setBusy(true);
    setError('');
    try {
      onDone(await api.request('confirmPhone', { params: { orderId }, ...(orderToken ? { orderToken } : {}) }));
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setBusy(false);
  }
  return (
    <section className="space-y-3 rounded-2xl border border-primary/40 bg-primary-soft/40 p-5 shadow-card" aria-label="Konfirmasi pesanan">
      <div className="flex items-center gap-2">
        <ShieldCheck aria-hidden className="size-5 text-primary-strong" />
        <h2 className="text-base font-extrabold">Konfirmasi pesanan Anda</h2>
      </div>
      <p className="text-sm leading-relaxed">Tekan tombol di bawah supaya pedagang memproses pesanan ini. Tanpa konfirmasi, pesanan batal sendiri dalam 60 menit.</p>
      <Button type="button" loading={busy} onClick={() => void confirm()} className="w-full">Ya, ini pesanan saya</Button>
      <FormError message={error || undefined} />
    </section>
  );
}
