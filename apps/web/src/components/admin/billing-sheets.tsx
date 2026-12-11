'use client';

import { PLAN_LABELS } from '@bakulanku/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { Sheet } from '@/components/ui/sheet';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { CYCLE_LABELS } from '@/lib/admin/subscription-form';
import {
  INVOICE_CYCLES, INVOICE_PLANS, cancelBody, invoiceBody, markPaidBody, priceFor, whyErrors, type InvoiceForm, type PriceList, type Why,
  newWhy,
} from '@/lib/admin/billing';

type Subscription = ResponseOf<'getAdminSubscription'>;
type Invoice = Subscription['invoices'][number];

/** The ticket and the reason that go with every change. */
export function WhyFields({ why, errors, disabled, onChange }: {
  why: Why; errors: { ticket?: string; reason?: string }; disabled: boolean; onChange: (patch: Partial<Why>) => void;
}) {
  // An error is about what was typed before: once the field is changed it no longer applies, until the next send.
  const [touched, setTouched] = useState({ ticket: false, reason: false });
  useEffect(() => setTouched({ ticket: false, reason: false }), [errors]);
  return (
    <>
      <TextField subtle label="Nomor tiket" value={why.ticket} error={touched.ticket ? undefined : errors.ticket} disabled={disabled} autoComplete="off" maxLength={60}
        onChange={(event) => { setTouched((t) => ({ ...t, ticket: true })); onChange({ ticket: event.target.value }); }} />
      <TextField subtle label="Alasan" value={why.reason} error={touched.reason ? undefined : errors.reason} disabled={disabled} autoComplete="off" maxLength={300}
        hint="Pemilik toko bisa membaca alasan ini di catatan audit mereka. Jangan tulis catatan internal atau data orang lain."
        onChange={(event) => { setTouched((t) => ({ ...t, reason: true })); onChange({ reason: event.target.value }); }} />
    </>
  );
}

/** Runs one change: keeps the form open and shows the message on a refusal, hands a lost access back, closes on success. */
function useSubmit(onAccessLost: (error: unknown) => void, onDone: (next: Subscription) => void, onClose: () => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (work: () => Promise<Subscription>) => {
    if (saving) return;
    setSaving(true);
    setError(undefined);
    try {
      onDone(await work());
      onClose();
    } catch (failure) {
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  };
  return { saving, error, setError, run };
}

function IssueForm({ storeId, onClose, onDone, onAccessLost }: {
  storeId: string; onClose: () => void; onDone: (next: Subscription) => void; onAccessLost: (error: unknown) => void;
}) {
  const [form, setForm] = useState<InvoiceForm>({ plan: 'pedagang', cycle: 'bulanan', periodStart: '', dueDate: '' });
  const [why, setWhy] = useState<Why>(newWhy);
  const [errors, setErrors] = useState<{ ticket?: string; reason?: string }>({});
  const [prices, setPrices] = useState<PriceList>();
  const [priceError, setPriceError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const { saving, error, setError, run } = useSubmit(onAccessLost, onDone, onClose);

  useEffect(() => {
    let live = true;
    setPriceError(undefined);
    api.request('getPlanPrices').then((list) => live && setPrices(list), (failure) => {
      if (!live) return;
      if (isAccessLost(failure)) onAccessLost(failure);
      else setPriceError(errorMessage(failure));
    });
    return () => { live = false; };
  }, [onAccessLost, attempt]);

  const price = priceFor(prices, form.plan, form.cycle);
  const set = (patch: Partial<InvoiceForm>) => { setForm((f) => ({ ...f, ...patch })); setError(undefined); };

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = whyErrors(why);
    setErrors(found);
    const result = invoiceBody(form, why);
    if (found.ticket || found.reason) return;
    if ('error' in result) return setError(result.error);
    void run(() => api.request('createInvoice', { params: { targetStoreId: storeId }, body: result.body }));
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SearchDropdown
          label="Paket"
          value={form.plan}
          disabled={saving}
          onChange={(val) => set({ plan: val as InvoiceForm['plan'] })}
          options={INVOICE_PLANS.map((plan) => ({ value: plan, label: PLAN_LABELS[plan] }))}
          searchPlaceholder="Cari paket…"
        />
        <SearchDropdown
          label="Siklus"
          value={form.cycle}
          disabled={saving}
          onChange={(val) => set({ cycle: val as InvoiceForm['cycle'] })}
          options={INVOICE_CYCLES.map((cycle) => ({ value: cycle, label: CYCLE_LABELS[cycle] }))}
          searchPlaceholder="Cari siklus…"
        />
      </div>
      {priceError ? (
        <div role="alert" className="flex flex-col gap-2 rounded-xl bg-surface p-3.5 text-sm">
          <p className="font-semibold">Harga paket belum bisa dimuat. {priceError}</p>
          <Button type="button" variant="outline" onClick={() => setAttempt((n) => n + 1)}>Coba lagi</Button>
        </div>
      ) : <p className="rounded-xl bg-surface p-3.5 text-sm font-semibold" role="status">{price.text}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField subtle label="Periode mulai" type="date" value={form.periodStart} disabled={saving} onChange={(event) => set({ periodStart: event.target.value })} />
        <TextField subtle label="Jatuh tempo" type="date" value={form.dueDate} disabled={saving} optional
          hint="Kosongkan bila sama dengan tanggal mulai." onChange={(event) => set({ dueDate: event.target.value })} />
      </div>
      <WhyFields why={why} errors={errors} disabled={saving} onChange={(patch) => setWhy((w) => ({ ...w, ...patch }))} />
      <p className="text-xs text-muted-foreground">Jumlahnya diambil dari harga paket, bukan diketik di sini. Tidak ada pembayaran lewat aplikasi.</p>
      <FormError message={error} />
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Batal</Button>
        <Button type="submit" loading={saving} disabled={!price.canIssue}>Terbitkan tagihan</Button>
      </div>
    </form>
  );
}

export function IssueInvoiceSheet({ storeId, open, onClose, onDone, onAccessLost }: {
  storeId: string; open: boolean; onClose: () => void; onDone: (next: Subscription) => void; onAccessLost: (error: unknown) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()} title="Terbitkan tagihan"
      description="Tagihan langganan untuk satu periode, dibayar lewat transfer yang Anda konfirmasi sendiri.">
      {open && <IssueForm storeId={storeId} onClose={onClose} onDone={onDone} onAccessLost={onAccessLost} />}
    </Sheet>
  );
}

function SettleForm({ storeId, invoice, mode, onClose, onDone, onAccessLost }: {
  storeId: string; invoice: Invoice; mode: 'pay' | 'cancel'; onClose: () => void; onDone: (next: Subscription) => void; onAccessLost: (error: unknown) => void;
}) {
  const [reference, setReference] = useState('');
  const [why, setWhy] = useState<Why>(newWhy);
  const [errors, setErrors] = useState<{ ticket?: string; reason?: string; reference?: string }>({});
  const { saving, error, setError, run } = useSubmit(onAccessLost, onDone, onClose);
  const params = { targetStoreId: storeId, invoiceId: invoice.id };

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = whyErrors(why);
    const paid = mode === 'pay' ? markPaidBody(reference, why) : undefined;
    setErrors({ ...found, ...(paid && 'error' in paid ? { reference: paid.error } : {}) });
    if (found.ticket || found.reason || (paid && 'error' in paid)) return;
    if (paid && 'body' in paid) void run(() => api.request('markInvoicePaid', { params, body: paid.body }));
    else void run(() => api.request('cancelInvoice', { params, body: cancelBody(why) }));
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {mode === 'pay' ? (
        <>
          <p className="rounded-lg bg-muted p-3 font-semibold">
            Menandai lunas mengubah paket toko menjadi {PLAN_LABELS[invoice.plan]} ({CYCLE_LABELS[invoice.cycle ?? 'bulanan']}) dan memperpanjang masa berlakunya.
            Lakukan hanya setelah transfer benar-benar masuk.
          </p>
          <TextField label="Catatan transfer" value={reference} error={errors.reference} disabled={saving} autoComplete="off" maxLength={100}
            hint="Mis. nomor bukti atau nama pengirim. Disimpan di tagihan." onChange={(event) => { setReference(event.target.value); setError(undefined); }} />
        </>
      ) : (
        <p className="rounded-lg bg-muted p-3 font-semibold">Tagihan yang dibatalkan tidak bisa dibuka lagi. Anda bisa menerbitkan tagihan baru untuk periode yang sama.</p>
      )}
      <WhyFields why={why} errors={errors} disabled={saving} onChange={(patch) => setWhy((w) => ({ ...w, ...patch }))} />
      <FormError message={error} />
      <Button type="submit" loading={saving} variant={mode === 'cancel' ? 'destructive' : 'default'}>{mode === 'pay' ? 'Tandai lunas' : 'Batalkan tagihan'}</Button>
      <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>Kembali</Button>
    </form>
  );
}

export function SettleInvoiceSheet({ storeId, invoice, mode, onClose, onDone, onAccessLost }: {
  storeId: string; invoice: Invoice | undefined; mode: 'pay' | 'cancel'; onClose: () => void; onDone: (next: Subscription) => void; onAccessLost: (error: unknown) => void;
}) {
  return (
    <Sheet open={invoice !== undefined} onOpenChange={(next) => !next && onClose()} title={mode === 'pay' ? 'Tandai tagihan lunas' : 'Batalkan tagihan'}
      description="Dicatat di catatan audit bersama nomor tiket dan alasan.">
      {invoice && <SettleForm storeId={storeId} invoice={invoice} mode={mode} onClose={onClose} onDone={onDone} onAccessLost={onAccessLost} />}
    </Sheet>
  );
}
