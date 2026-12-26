'use client';

import { PICKUP_CODE_LENGTH } from '@bakulanku/shared';
import { CircleCheck } from 'lucide-react';
import { type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { cleanPickupCode } from '@/lib/orders/pickup';
import { cn } from '@/lib/utils';
import { type Channel, CHANNELS } from './pickup-shared';

export function PickupCodeForm({ code, onCodeChange, channel, onChannelChange, paidUpFront, error, sending, ready, onSubmit }: {
  code: string;
  onCodeChange: (code: string) => void;
  channel: Channel | '';
  onChannelChange: (channel: Channel) => void;
  paidUpFront: boolean;
  error: string;
  sending: boolean;
  ready: boolean;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
<form onSubmit={onSubmit} className="flex flex-col gap-4">
  <div className="flex flex-col gap-1.5">
    <label htmlFor="pickup-code-input" className="text-sm font-bold text-foreground">
      Kode ambil (4 angka)
    </label>
    <input
      id="pickup-code-input"
      type="text"
      inputMode="numeric"
      autoComplete="off"
      autoFocus
      maxLength={PICKUP_CODE_LENGTH}
      placeholder="••••"
      value={code}
      onChange={(event) => onCodeChange(cleanPickupCode(event.target.value))}
      className="min-h-16 w-full rounded-xl border border-border bg-surface/70 px-4 text-center text-3xl font-extrabold tracking-[0.5em] tabular-nums text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
    />
  </div>

  {paidUpFront ? (
    <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success-soft/60 px-4 py-3">
      <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-strong" />
      <div className="min-w-0">
        <p className="text-sm font-extrabold text-success-strong">Sudah lunas di muka (Transfer / QRIS)</p>
        <p className="mt-0.5 text-xs leading-relaxed text-foreground/85">
          Pembayaran sudah diverifikasi sebelumnya. Cukup cocokkan barang dan masukkan kode ambil.
        </p>
      </div>
    </div>
  ) : (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-bold text-foreground">Metode pembayaran</legend>
      <div className="grid grid-cols-2 gap-2.5">
        {CHANNELS.map(({ value, label, icon: Icon }) => {
          const selected = channel === value;
          return (
            <label
              key={value}
              className={cn(
                'relative flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors',
                'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                selected
                  ? 'border-primary bg-primary-soft/80 font-bold text-primary-strong shadow-xs'
                  : 'border-border bg-surface/60 font-semibold text-foreground hover:bg-card',
              )}
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              <span>{label}</span>
              <input
                type="radio"
                name="cara-bayar"
                value={value}
                checked={selected}
                onChange={() => onChannelChange(value)}
                className="absolute inset-0 cursor-pointer appearance-none rounded-xl opacity-0"
              />
            </label>
          );
        })}
      </div>
    </fieldset>
  )}

  <FormError message={error} />

  <Button type="submit" size="lg" loading={sending} disabled={!ready}>
    {paidUpFront ? 'Serahkan barang' : 'Sudah dibayar, serahkan'}
  </Button>
</form>
  );
}
