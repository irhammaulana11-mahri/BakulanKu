'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Banknote } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { RupiahField } from '@/components/ui/form-controls';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextField } from '@/components/ui/text-field';
import { api, ApiError, errorMessage, newIdempotencyKey } from '@/lib/api';
import { differenceLabel, nonCashLabel, shiftTime, validateShiftAmount, type Shift } from '@/lib/pos/shift';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';

function OpenSheet({ open, onOpenChange, storeId, suggested, onOpened }: {
  open: boolean; onOpenChange: (open: boolean) => void; storeId: string; suggested: number | null; onOpened: () => void;
}) {
  const formId = useId();
  const [amount, setAmount] = useState<number | null>(null);
  const [error, setError] = useState<string>();
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const keyRef = useRef<string | null>(null);

  useEffect(() => {
    if (open) { setAmount(null); setError(undefined); setSubmitError(null); keyRef.current = null; }
  }, [open]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validateShiftAmount(amount, 'uang di laci');
    if (checked.amount) { setError(checked.amount); return; }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await api.request('openShift', { params: { storeId }, body: { openingFloat: amount! }, idempotencyKey: (keyRef.current ??= newIdempotencyKey()) });
      onOpened();
      onOpenChange(false);
    } catch (failure) {
      setSubmitError(failure);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !submitting && onOpenChange(next)}
      title="Buka shift"
      subtitle="Hitung uang tunai di laci sekarang, lalu isi jumlahnya."
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button type="button" variant="ghost" disabled={submitting} onClick={() => onOpenChange(false)} className="border border-border bg-card text-foreground hover:bg-surface">Batal</Button>
          <Button type="submit" form={formId} loading={submitting}>Buka shift</Button>
        </div>
      )}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <RupiahField
          label="Uang tunai di laci (modal awal)"
          value={amount}
          onChange={(value) => { setAmount(value); setError(undefined); keyRef.current = null; }}
          error={error}
          hint="Isi 0 kalau laci kosong."
        />
        {suggested !== null && (
          <div className="rounded-xl border bg-surface p-3 text-sm">
            <p>Shift sebelumnya menutup dengan <strong>{formatRupiah(suggested)}</strong> di laci. Hitung ulang uangnya, lalu pastikan angkanya sama.</p>
            <Button type="button" variant="ghost" className="mt-2 border border-border bg-card" onClick={() => { setAmount(suggested); setError(undefined); keyRef.current = null; }}>
              Sudah saya hitung: {formatRupiah(suggested)}
            </Button>
          </div>
        )}
        {submitError ? <FormError message={errorMessage(submitError)} /> : null}
      </form>
    </PreviewDrawer>
  );
}

function CloseSheet({ open, onOpenChange, storeId, shiftId, onClosed }: {
  open: boolean; onOpenChange: (open: boolean) => void; storeId: string; shiftId: string; onClosed: (shift: Shift) => void;
}) {
  const formId = useId();
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ amount?: string; note?: string }>({});
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) { setAmount(null); setNote(''); setErrors({}); setSubmitError(null); }
  }, [open]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validateShiftAmount(amount, 'uang di laci');
    if (checked.amount) { setErrors({ amount: checked.amount }); return; }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const closed = await api.request('closeShift', { params: { storeId, shiftId }, body: { countedCash: amount!, ...(note.trim() ? { note: note.trim() } : {}) } });
      onClosed(closed);
      onOpenChange(false);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'catatan_wajib') setErrors({ note: failure.message });
      else setSubmitError(failure);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !submitting && onOpenChange(next)}
      title="Tutup shift"
      subtitle="Hitung semua uang tunai di laci, lalu isi jumlahnya. Hitungan sistem baru kelihatan setelah Anda menutup."
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button type="button" variant="ghost" disabled={submitting} onClick={() => onOpenChange(false)} className="border border-border bg-card text-foreground hover:bg-surface">Batal</Button>
          <Button type="submit" form={formId} loading={submitting}>Tutup shift</Button>
        </div>
      )}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <RupiahField
          label="Uang tunai di laci sekarang"
          value={amount}
          onChange={(value) => { setAmount(value); setErrors((previous) => ({ ...previous, amount: undefined })); }}
          error={errors.amount}
        />
        <TextField
          subtle
          label="Catatan"
          optional
          hint="Wajib diisi kalau uang di laci tidak sama dengan hitungan sistem."
          placeholder="Contoh: Uang kembalian kurang"
          value={note}
          onChange={(event) => { setNote(event.target.value); setErrors((previous) => ({ ...previous, note: undefined })); }}
          error={errors.note}
          maxLength={300}
        />
        {submitError ? <FormError message={errorMessage(submitError)} /> : null}
      </form>
    </PreviewDrawer>
  );
}

/** The cashier's shift at the top of the Kasir: open it with the drawer's cash, close it with the count. Not required to sell. */
export function ShiftCard() {
  const { store } = useMerchantStore();
  const current = useLoad((signal) => api.request('getCurrentShift', { params: { storeId: store.storeId }, signal }), store.storeId);
  const [sheet, setSheet] = useState<'open' | 'close' | null>(null);
  const [result, setResult] = useState<Shift | null>(null);
  if (current.error || !current.data) return null;
  const { shift, suggestedOpeningFloat } = current.data;

  if (result) {
    const nonCash = result.nonCash ? nonCashLabel(result.nonCash) : '';
    return (
      <section aria-labelledby="shift-selesai" className="mb-4 rounded-2xl border bg-card p-4 shadow-xs">
        <h2 id="shift-selesai" className="text-base font-extrabold">Shift ditutup</h2>
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Seharusnya di laci</dt><dd className="text-right font-bold tabular-nums">{formatRupiah(result.expectedCash ?? 0)}</dd>
          <dt className="text-muted-foreground">Anda hitung</dt><dd className="text-right font-bold tabular-nums">{formatRupiah(result.countedCash ?? 0)}</dd>
          <dt className="text-muted-foreground">Selisih</dt>
          <dd className={cn('text-right font-extrabold', result.difference === 0 ? 'text-success-strong' : 'text-destructive')}>{differenceLabel(result.difference ?? 0)}</dd>
        </dl>
        {nonCash && <p className="mt-2 text-sm text-muted-foreground">Masuk tanpa lewat laci: {nonCash}.</p>}
        {result.difference !== 0 && <p className="mt-2 text-sm text-muted-foreground">Selisih dicatat atas nama {result.cashierName}. Buku kas tidak berubah.</p>}
        <Button type="button" className="mt-3" onClick={() => { setResult(null); current.reload(); }}>Selesai</Button>
      </section>
    );
  }

  return (
    <>
      <section aria-label="Shift kasir" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-xs">
        <div className="flex min-w-0 items-center gap-3">
          <Banknote aria-hidden className="size-5 shrink-0 text-primary-strong" />
          {shift ? (
            <p className="text-sm">
              <span className="font-bold">Shift dibuka {shift.cashierName}</span>
              <span className="text-muted-foreground"> · pukul {shiftTime(shift.openedAt)} · modal {formatRupiah(shift.openingFloat)}</span>
            </p>
          ) : (
            <p className="text-sm">
              <span className="font-bold">Shift belum dibuka</span>
              <span className="text-muted-foreground"> · catat uang di laci supaya selisihnya ketahuan.</span>
            </p>
          )}
        </div>
        <Button type="button" variant={shift ? 'ghost' : undefined} className={shift ? 'border border-border bg-card text-foreground hover:bg-surface' : undefined} onClick={() => setSheet(shift ? 'close' : 'open')}>
          {shift ? 'Tutup shift' : 'Buka shift'}
        </Button>
      </section>
      <OpenSheet open={sheet === 'open'} onOpenChange={(next) => setSheet(next ? 'open' : null)} storeId={store.storeId} suggested={suggestedOpeningFloat} onOpened={current.reload} />
      {shift && (
        <CloseSheet
          open={sheet === 'close'} onOpenChange={(next) => setSheet(next ? 'close' : null)} storeId={store.storeId} shiftId={shift.id}
          onClosed={(closed) => { setResult(closed); current.reload(); }}
        />
      )}
    </>
  );
}
