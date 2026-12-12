'use client';

import { formatRupiah, ORDER_STATUS_LABELS, phoneSchema } from '@bakulanku/shared';
import { MessageCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';

type Found = ResponseOf<'verifyFindOrders'>['orders'][number];

/** For a buyer who lost the code: a WhatsApp code to the number that ordered, then the orders still running. No sign-in. */
export function FindOrders({ onOpen }: { onOpen: (order: { orderId: string; trackingToken: string }) => void }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code' | 'list'>('phone');
  const [orders, setOrders] = useState<Found[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function ask(event: FormEvent) {
    event.preventDefault();
    if (!phoneSchema.safeParse(phone).success) return setError('Isi nomor WhatsApp yang dipakai saat memesan, contoh 0812 3456 7890.');
    setBusy(true);
    setError('');
    try {
      await api.request('requestFindOrders', { body: { phone } });
      setStep('code');
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setBusy(false);
  }

  async function check(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api.request('verifyFindOrders', { body: { phone, code: code.trim() } });
      setOrders(result.orders);
      setStep('list');
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setBusy(false);
  }

  return (
    <Card className="rounded-2xl p-5 shadow-card sm:p-6" aria-label="Cari pesanan lewat WhatsApp">
      <div className="mb-3 flex items-center gap-2">
        <MessageCircle aria-hidden className="size-5 text-primary-strong" />
        <h2 className="text-base font-extrabold">Lupa kode pesanan?</h2>
      </div>
      {step === 'phone' && (
        <form onSubmit={ask} noValidate className="space-y-3">
          <p className="text-sm text-muted-foreground">Kami kirim kode ke WhatsApp Anda, lalu Anda bisa melihat pesanan yang masih berjalan.</p>
          <PhoneField subtle label="Nomor WhatsApp untuk kode" value={phone} disabled={busy} onChange={(e) => setPhone(e.target.value)} />
          <Button type="submit" loading={busy} className="w-full sm:w-auto">Kirim kode</Button>
        </form>
      )}
      {step === 'code' && (
        <form onSubmit={check} noValidate className="space-y-3">
          <p className="text-sm text-muted-foreground">Jika nomor itu punya pesanan yang berjalan, kode 6 angka sudah dikirim lewat WhatsApp. Jangan berikan kode ini kepada siapa pun.</p>
          <TextField subtle label="Kode 6 angka" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} disabled={busy}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy} disabled={code.length !== 6}>Lihat pesanan</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => { setStep('phone'); setCode(''); setError(''); }}>Ganti nomor</Button>
          </div>
        </form>
      )}
      {step === 'list' && (
        orders.length === 0
          ? <p className="text-sm text-muted-foreground">Tidak ada pesanan yang sedang berjalan untuk nomor ini.</p>
          : (
            <ul className="divide-y">
              {orders.map((order) => (
                <li key={order.orderId} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-bold">{order.storeName} · {order.code}</p>
                    <p className="text-xs text-muted-foreground">{ORDER_STATUS_LABELS[order.status]} · {formatRupiah(order.total)}</p>
                  </div>
                  <Button type="button" variant="outline" onClick={() => onOpen({ orderId: order.orderId, trackingToken: order.trackingToken })}>Buka</Button>
                </li>
              ))}
            </ul>
          )
      )}
      <FormError message={error || undefined} />
    </Card>
  );
}
