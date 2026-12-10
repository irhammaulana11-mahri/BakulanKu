'use client';

import { BANK_NAMES, PLAN_LABELS } from '@bakulanku/shared';
import { CheckCircle2, CreditCard, Landmark, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { WhyFields } from '@/components/admin/billing-sheets';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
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
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <form onSubmit={save} noValidate className="flex flex-col gap-5 lg:col-span-7">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {current.items.map((line) => (
            <TextField
              subtle
              key={lineKey(line.plan, line.cycle)}
              label={`${PLAN_LABELS[line.plan]} (${CYCLE_LABELS[line.cycle]})`}
              inputMode="numeric"
              autoComplete="off"
              disabled={saving}
              value={form[lineKey(line.plan, line.cycle)] ?? ''}
              hint="Kosong = belum diatur, 0 = gratis"
              onChange={(event) => {
                setForm((f) => ({ ...f, [lineKey(line.plan, line.cycle)]: event.target.value }));
                setError(undefined);
                setSaved(false);
              }}
            />
          ))}
        </div>

        <WhyFields why={why} errors={errors} disabled={saving} onChange={(patch) => setWhy((w) => ({ ...w, ...patch }))} />
        <FormError message={error} />

        <div>
          <Button type="submit" loading={saving}>Simpan harga</Button>
        </div>

        {saved && (
          <p role="status" className="inline-flex items-center gap-2 rounded-xl bg-success-soft px-3.5 py-2.5 text-sm font-bold text-success-strong">
            <CheckCircle2 aria-hidden className="size-4 shrink-0" />
            Harga tersimpan dan tercatat di audit.
          </p>
        )}
      </form>

      <aside aria-label="Ringkasan harga berlaku" className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border bg-surface p-5">
          <div className="flex items-center gap-2">
            <CreditCard aria-hidden className="size-4 text-primary-strong" />
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Ringkasan Harga Berlaku</p>
          </div>
          <dl className="mt-4 divide-y">
            {current.items.map((line) => (
              <div key={lineKey(line.plan, line.cycle)} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <dt className="text-sm font-medium text-muted-foreground">
                  {PLAN_LABELS[line.plan]} · {CYCLE_LABELS[line.cycle]}
                </dt>
                <dd className="text-sm font-extrabold tabular-nums text-foreground">
                  {priceText(line.amount)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Tagihan yang sudah terbit tidak berubah. Halaman harga untuk calon pedagang tidak ikut berubah karena diatur terpisah.
        </p>
      </aside>
    </div>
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
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <form onSubmit={save} noValidate className="flex flex-col gap-4 lg:col-span-7">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField subtle label="Bank" value={form.bankName} disabled={saving} onChange={(event) => set({ bankName: event.target.value })}>
            <option value="">Pilih bank</option>
            {BANK_NAMES.map((name) => <option key={name} value={name}>{name}</option>)}
          </SelectField>
          <TextField subtle label="Atas nama" autoComplete="off" disabled={saving} value={form.accountHolder} onChange={(event) => set({ accountHolder: event.target.value })} />
        </div>

        <TextField
          subtle
          label="Nomor rekening"
          inputMode="numeric"
          autoComplete="off"
          disabled={saving}
          value={form.accountNumber}
          hint={account.configured ? 'Ketik ulang nomor lengkapnya. Nomor lama tidak ditampilkan.' : undefined}
          onChange={(event) => set({ accountNumber: event.target.value })}
        />

        <WhyFields why={why} errors={errors} disabled={saving} onChange={(patch) => setWhy((w) => ({ ...w, ...patch }))} />

        <TextField
          subtle
          label="Kode authenticator yang baru"
          inputMode="numeric"
          autoComplete="one-time-code"
          disabled={saving}
          value={code}
          hint="6 angka dari aplikasi authenticator. Tiap kode hanya berlaku sekali."
          onChange={(event) => { setCode(digitsOnly(event.target.value)); setError(undefined); }}
        />

        <FormError message={error} />

        <div>
          <Button type="submit" loading={saving}>Simpan rekening</Button>
        </div>

        {saved && (
          <p role="status" className="inline-flex items-center gap-2 rounded-xl bg-success-soft px-3.5 py-2.5 text-sm font-bold text-success-strong">
            <CheckCircle2 aria-hidden className="size-4 shrink-0" />
            Rekening tersimpan dan tercatat di audit.
          </p>
        )}
      </form>

      <aside aria-label="Rekening penerima aktif" className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Landmark aria-hidden className="size-4 text-primary-strong" />
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Rekening Aktif</p>
            </div>
            <Badge tone={account.configured ? 'success' : 'neutral'}>
              {account.configured ? 'Terkonfigurasi' : 'Belum diisi'}
            </Badge>
          </div>
          {account.configured ? (
            <div className="mt-4 space-y-1">
              <p className="text-lg font-extrabold">{account.bankName}</p>
              <p className="font-mono text-base font-bold tabular-nums text-foreground">{account.accountNumberMasked}</p>
              <p className="text-sm text-muted-foreground">a.n. {account.accountHolder}</p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              Rekening belum diisi. Pemilik toko belum bisa melihat tujuan transfer tagihan.
            </p>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl border bg-surface p-4 text-xs leading-relaxed text-muted-foreground">
          <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
          <span>
            Pemilik toko melihat rekening ini hanya saat tokonya punya tagihan yang belum dibayar. Pengingat lewat WhatsApp tidak memuat nomor rekening.
          </span>
        </div>
      </aside>
    </div>
  );
}

export function PlanPricesSettings({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const prices = useLoad(() => api.request('getPlanPrices'), 'plan-prices');
  const lost = isAccessLost(prices.error);
  useEffect(() => { if (lost) onAccessLost(prices.error); }, [lost, prices.error, onAccessLost]);

  if (prices.data) {
    return (
      <section aria-labelledby="harga-paket" className="flex flex-col gap-4">
        <h2 id="harga-paket" className="text-lg font-extrabold">Harga paket</h2>
        <PricesForm initial={prices.data} onAccessLost={onAccessLost} />
      </section>
    );
  }
  if (prices.error && !lost) return <ErrorBlock error={prices.error} onRetry={prices.reload} retrying={prices.loading} />;
  return <StatusBlock kind="loading" title="Memuat harga paket…" />;
}

export function PlatformAccountSettings({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const account = useLoad(() => api.request('getPlatformBankAccount'), 'platform-bank-account');
  const lost = isAccessLost(account.error);
  useEffect(() => { if (lost) onAccessLost(account.error); }, [lost, account.error, onAccessLost]);

  if (account.data) {
    return (
      <section aria-labelledby="rekening-platform" className="flex flex-col gap-4">
        <h2 id="rekening-platform" className="text-lg font-extrabold">Rekening penerima langganan</h2>
        <PlatformAccountForm initial={account.data} onAccessLost={onAccessLost} />
      </section>
    );
  }
  if (account.error && !lost) return <ErrorBlock error={account.error} onRetry={account.reload} retrying={account.loading} />;
  return <StatusBlock kind="loading" title="Memuat rekening penerima…" />;
}

export function BillingSettings({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  return (
    <div className="space-y-8">
      <PlanPricesSettings onAccessLost={onAccessLost} />
      <PlatformAccountSettings onAccessLost={onAccessLost} />
    </div>
  );
}
