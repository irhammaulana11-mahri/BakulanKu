'use client';

import { RotateCcw, Search } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { OrderStatusView } from '@/components/buyer/order-status-view';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { trackBody, trackErrors, type TrackErrors } from '@/lib/buyer/track-order';

import { FindOrders } from './find-orders';

type FoundOrder = { orderId: string; trackingToken: string };

/** Follow an order with its code and the number that ordered. Results render inline below the search card. */
export function TrackForm() {
  const [form, setForm] = useState({ code: '', phone: '' });
  const [errors, setErrors] = useState<TrackErrors>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<FoundOrder | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = trackErrors(form);
    setErrors(nextErrors);
    setFailure('');
    if (nextErrors.code || nextErrors.phone) return;
    setBusy(true);
    try {
      const result = await api.request('lookupOrder', { body: trackBody(form) });
      setFound(result);
      requestAnimationFrame(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  function resetSearch() {
    setFound(null);
    setFailure('');
    setErrors({});
  }

  return (
    <div className="space-y-8">
      <Card className="rounded-2xl p-5 shadow-card sm:p-6">
        <form onSubmit={submit} noValidate className="space-y-4">
          <div className="flex flex-col gap-4 md:flex-row md:items-start">
            <div className="min-w-0 flex-1">
              <TextField
                subtle
                label="Kode pesanan"
                placeholder="BK-7K3M9Q"
                value={form.code}
                error={errors.code}
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={14}
                disabled={busy}
                onChange={(event) => setForm((f) => ({ ...f, code: event.target.value }))}
              />
            </div>
            <div className="min-w-0 flex-1">
              <PhoneField
                subtle
                label="Nomor WhatsApp saat memesan"
                value={form.phone}
                error={errors.phone}
                disabled={busy}
                onChange={(event) => setForm((f) => ({ ...f, phone: event.target.value }))}
              />
            </div>
            <div className="md:w-48 md:shrink-0 md:pt-7">
              <Button type="submit" size="lg" loading={busy} className="w-full whitespace-nowrap">
                {!busy && <Search aria-hidden className="size-4" />}
                {busy ? 'Mencari…' : 'Lacak pesanan'}
              </Button>
            </div>
          </div>

          <FormError message={failure} />

          <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">
            Kode pesanan (contoh: <span className="font-semibold text-foreground">BK-7K3M9Q</span>) ada di pesan WhatsApp atau struk belanja. Gunakan nomor WhatsApp yang sama dengan saat memesan.
          </p>
        </form>
      </Card>

      {!found && <FindOrders onOpen={(order) => setFound(order)} />}

      {found && (
        <section ref={resultRef} id="hasil-lacak" aria-label="Hasil pelacakan pesanan" className="scroll-mt-20 space-y-4">
          <div className="flex flex-col gap-3 border-b pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-foreground">Hasil Pelacakan</h2>
              <p className="text-xs text-muted-foreground">Status pesanan ditampilkan langsung di bawah.</p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={resetSearch}
              className="w-full gap-1.5 border border-border bg-card text-sm text-foreground hover:bg-surface sm:w-auto"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Cari pesanan lain
            </Button>
          </div>

          <OrderStatusView key={`${found.orderId}-${found.trackingToken}`} orderId={found.orderId} initialToken={found.trackingToken} embedded />
        </section>
      )}
    </div>
  );
}
