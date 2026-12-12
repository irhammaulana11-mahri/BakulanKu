'use client';

import { formatRupiah, ORDER_STATUS_LABELS, phoneSchema, type OrderStatus } from '@bakulanku/shared';
import { ChevronRight, MessageCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatusBlock } from '@/components/ui/status-block';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { cn } from '@/lib/utils';

type Found = ResponseOf<'verifyFindOrders'>['orders'][number];

const STEPS = [
  { id: 'phone', label: '1. Nomor WA' },
  { id: 'code', label: '2. Kode 6 angka' },
  { id: 'list', label: '3. Daftar pesanan' },
] as const;

function statusTone(status: OrderStatus): 'neutral' | 'warning' | 'success' {
  if (status === 'siap_diambil' || status === 'selesai') return 'success';
  if (status === 'konfirmasi_harga' || status === 'dibatalkan' || status === 'menunggu_bayar') return 'warning';
  return 'neutral';
}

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

  function resetToPhone() {
    setStep('phone');
    setCode('');
    setError('');
  }

  const stepIndex = STEPS.findIndex((s) => s.id === step);

  return (
    <Card className="space-y-4 rounded-2xl p-5 shadow-card sm:p-6" aria-label="Cari pesanan lewat WhatsApp">
      <div className="flex items-start gap-3 border-b pb-4">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
        >
          <MessageCircle className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-foreground">Lupa kode pesanan?</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Kami kirim kode ke WhatsApp Anda untuk melihat pesanan yang masih berjalan.
          </p>
        </div>
      </div>

      <ol aria-label="Langkah cari pesanan" className="grid grid-cols-3 gap-2">
        {STEPS.map((item, idx) => {
          const active = idx === stepIndex;
          const done = idx < stepIndex;
          return (
            <li
              key={item.id}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'rounded-xl border px-2.5 py-2 text-center text-xs font-bold transition-colors',
                active
                  ? 'border-primary bg-primary-soft/80 text-primary-strong'
                  : done
                    ? 'border-success/30 bg-success-soft/60 text-success-strong'
                    : 'border-border bg-surface/60 text-muted-foreground',
              )}
            >
              {item.label}
            </li>
          );
        })}
      </ol>

      {step === 'phone' && (
        <form onSubmit={ask} noValidate className="space-y-4">
          <PhoneField
            subtle
            label="Nomor WhatsApp untuk kode"
            value={phone}
            disabled={busy}
            onChange={(e) => {
              setPhone(e.target.value);
              if (error) setError('');
            }}
          />
          <FormError message={error || undefined} />
          <Button type="submit" size="lg" loading={busy} className="w-full sm:w-auto">
            Kirim kode
          </Button>
        </form>
      )}

      {step === 'code' && (
        <form onSubmit={check} noValidate className="space-y-4">
          <p className="rounded-xl bg-surface/80 p-3 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Jika nomor tersebut punya pesanan yang berjalan, kode 6 angka sudah dikirim lewat WhatsApp.{' '}
            <strong className="font-semibold text-foreground">Jangan berikan kode ini kepada siapa pun.</strong>
          </p>
          <TextField
            subtle
            label="Kode 6 angka"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="••••••"
            maxLength={6}
            value={code}
            disabled={busy}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, ''));
              if (error) setError('');
            }}
          />
          <FormError message={error || undefined} />
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            <Button type="submit" size="lg" loading={busy} disabled={code.length !== 6} className="w-full sm:w-auto">
              Lihat pesanan
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={resetToPhone} className="w-full sm:w-auto">
              Ganti nomor
            </Button>
          </div>
        </form>
      )}

      {step === 'list' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <StatusBlock
              kind="empty"
              title="Belum ada pesanan berjalan"
              description="Tidak ada pesanan yang sedang berjalan untuk nomor ini. Pesanan yang sudah selesai atau dibatalkan tidak muncul di sini."
            />
          ) : (
            <ul className="divide-y rounded-2xl border bg-surface/40">
              {orders.map((order) => (
                <li key={order.orderId} className="flex items-center justify-between gap-3 p-3.5 sm:px-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate font-bold text-foreground">
                      {order.storeName} · <span className="tabular-nums">{order.code}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <Badge tone={statusTone(order.status)}>{ORDER_STATUS_LABELS[order.status]}</Badge>
                      <span className="font-extrabold tabular-nums text-foreground">{formatRupiah(order.total)}</span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onOpen({ orderId: order.orderId, trackingToken: order.trackingToken })}
                    className="shrink-0 gap-1"
                  >
                    Buka
                    <ChevronRight aria-hidden className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <FormError message={error || undefined} />
          <Button type="button" variant="ghost" onClick={resetToPhone} className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto">
            Cari dengan nomor lain
          </Button>
        </div>
      )}
    </Card>
  );
}
