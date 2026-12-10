'use client';

import { BANK_NAMES, PLAN_LABELS } from '@bakulanku/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { WhyFields } from '@/components/admin/billing-sheets';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { digitsOnly } from '@/lib/login';
import { lineKey, platformAccountBody, priceBody, priceFormOf, priceText, whyErrors, type PriceForm, type Why } from '@/lib/admin/billing';
import { CYCLE_LABELS } from '@/lib/admin/subscription-form';
import { emptyBankForm, formOf, type BankForm } from '@/lib/store/bank-account';
import { useLoad } from '@/lib/use-load';
import { isAccessLost } from './access';

const NO_WHY: Why = { ticket: '', reason: '' };

function PricesForm({ initial, onAccessLost }: { initial: ResponseOf<'getPlanPrices'>; onAccessLost: (error: unknown) => void }) {
  const [current, setCurrent] = useState(initial);
  const [form, setForm] = useState<PriceForm>(() => priceFormOf(initial));
  const [why, setWhy] = useState<Why>(NO_WHY);
  const [errors, setErrors] = useState<{ ticket?: string; reason?: string }>({});
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaved(false);
    setError(undefined);
    const found = whyErrors(why);
    setErrors(found);
    const result = priceBody(form, current, why);
    if (found.ticket || found.reason) return;
    if ('error' in result) return setError(result.error);
    setSaving(true);
    setError(undefined);
    try {
      const next = await api.request('changePlanPrices', { body: result.body });
      setCurrent(next);
      setForm(priceFormOf(next));
      setWhy(NO_WHY);
      setSaved(true);
    } catch (failure) {
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4">
      {current.items.map((line) => (
        <TextField key={lineKey(line.plan, line.cycle)} label={`${PLAN_LABELS[line.plan]}, ${CYCLE_LABELS[line.cycle].toLowerCase()} (rupiah)`}
          inputMode="numeric" autoComplete="off" disabled={saving} value={form[lineKey(line.plan, line.cycle)] ?? ''}
          hint={`Sekarang: ${priceText(line.amount)}. Kosong = belum diatur (belum bisa ditagih), 0 = gratis (tanpa tagihan).`}
          onChange={(event) => { setForm((f) => ({ ...f, [lineKey(line.plan, line.cycle)]: event.target.value })); setError(undefined); setSaved(false); }} />
      ))}
      <WhyFields why={why} errors={errors} disabled={saving} onChange={(patch) => setWhy((w) => ({ ...w, ...patch }))} />
      <p className="text-sm text-muted-foreground">
        Tagihan yang sudah terbit tidak berubah. Halaman harga untuk calon pedagang tidak ikut berubah: itu diatur terpisah.
      </p>
      <FormError message={error} />
      <Button type="submit" loading={saving}>Simpan harga</Button>
      <p role="status" className="font-semibold">{saved && 'Harga tersimpan dan tercatat di audit.'}</p>
    </form>
  );
}

function PlatformAccountForm({ initial, onAccessLost }: { initial: ResponseOf<'getPlatformBankAccount'>; onAccessLost: (error: unknown) => void }) {
  const [account, setAccount] = useState(initial);
  const [form, setForm] = useState<BankForm>(() => (initial.configured ? formOf(initial) : emptyBankForm));
  const [why, setWhy] = useState<Why>(NO_WHY);
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<{ ticket?: string; reason?: string }>({});
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<BankForm>) => { setForm((f) => ({ ...f, ...patch })); setError(undefined); setSaved(false); };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaved(false);
    setError(undefined);
    const found = whyErrors(why);
    setErrors(found);
    const result = platformAccountBody(form, why, code);
    if (found.ticket || found.reason) return;
    if ('error' in result) return setError(result.error);
    setSaving(true);
    setError(undefined);
    // A code works once: whatever the answer, the next try needs the next one.
    setCode('');
    try {
      const next = await api.request('changePlatformBankAccount', { body: result.body });
      setAccount(next);
      setForm(formOf(next));
      setWhy(NO_WHY);
      setSaved(true);
    } catch (failure) {
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4">
      <p className="rounded-lg bg-muted p-3 font-semibold">
        {account.configured ? `Sekarang: ${account.bankName}, ${account.accountNumberMasked}, atas nama ${account.accountHolder}` : 'Rekening belum diisi. Pemilik toko belum bisa melihat tujuan transfer.'}
      </p>
      <SelectField label="Bank" value={form.bankName} disabled={saving} onChange={(event) => set({ bankName: event.target.value })}>
        <option value="">Pilih bank</option>
        {BANK_NAMES.map((name) => <option key={name} value={name}>{name}</option>)}
      </SelectField>
      <TextField label="Nomor rekening" inputMode="numeric" autoComplete="off" disabled={saving} value={form.accountNumber}
        hint={account.configured ? 'Ketik ulang nomor lengkapnya. Nomor lama tidak ditampilkan.' : undefined}
        onChange={(event) => set({ accountNumber: event.target.value })} />
      <TextField label="Atas nama" autoComplete="off" disabled={saving} value={form.accountHolder} onChange={(event) => set({ accountHolder: event.target.value })} />
      <WhyFields why={why} errors={errors} disabled={saving} onChange={(patch) => setWhy((w) => ({ ...w, ...patch }))} />
      <TextField label="Kode authenticator yang baru" inputMode="numeric" autoComplete="one-time-code" disabled={saving} value={code}
        hint="6 angka dari aplikasi authenticator. Rekening ini tujuan transfer langganan, jadi perubahannya butuh kode baru, bukan hanya sesi admin. Tiap kode hanya berlaku sekali."
        onChange={(event) => { setCode(digitsOnly(event.target.value)); setError(undefined); }} />
      <p className="text-sm text-muted-foreground">
        Pemilik toko melihat rekening ini hanya saat tokonya punya tagihan yang belum dibayar. Pengingat lewat WhatsApp tidak memuat nomor rekening.
      </p>
      <FormError message={error} />
      <Button type="submit" loading={saving}>Simpan rekening</Button>
      <p role="status" className="font-semibold">{saved && 'Rekening tersimpan dan tercatat di audit.'}</p>
    </form>
  );
}

export function BillingSettings({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const prices = useLoad(() => api.request('getPlanPrices'), 'plan-prices');
  const account = useLoad(() => api.request('getPlatformBankAccount'), 'platform-bank-account');
  const lost = [prices.error, account.error].find(isAccessLost);
  useEffect(() => { if (lost) onAccessLost(lost); }, [lost, onAccessLost]);

  const wait = (load: { error: unknown; loading: boolean; reload: () => void }) => (
    load.error && !isAccessLost(load.error)
      ? <ErrorBlock error={load.error} onRetry={load.reload} retrying={load.loading} />
      : <StatusBlock kind="loading" title="Memuat…" />
  );
  return (
    <>
      <section aria-labelledby="harga-paket" className="mt-8 flex flex-col gap-4">
        <h2 id="harga-paket" className="text-xl font-extrabold">Harga paket</h2>
        {prices.data ? <PricesForm initial={prices.data} onAccessLost={onAccessLost} /> : wait(prices)}
      </section>
      <section aria-labelledby="rekening-platform" className="mt-8 flex flex-col gap-4">
        <h2 id="rekening-platform" className="text-xl font-extrabold">Rekening penerima langganan</h2>
        {account.data ? <PlatformAccountForm initial={account.data} onAccessLost={onAccessLost} /> : wait(account)}
      </section>
    </>
  );
}
