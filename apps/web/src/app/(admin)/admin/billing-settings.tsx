'use client';

import { BANK_NAMES, PLAN_LABELS } from '@bakulanku/shared';
import { CreditCard, Landmark, RotateCcw, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { WhyFields } from '@/components/admin/billing-sheets';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { digitsOnly } from '@/lib/login';
import { lineKey, newWhy, platformAccountBody, priceBody, priceFormOf, priceText, whyErrors, type PriceForm, type Why } from '@/lib/admin/billing';
import { CYCLE_LABELS } from '@/lib/admin/subscription-form';
import { emptyBankForm, formOf, type BankForm } from '@/lib/store/bank-account';
import { useLoad } from '@/lib/use-load';
import { isAccessLost } from './access';


function livePricePreview(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return 'Belum diatur';
  if (!/^\d+$/.test(trimmed)) return undefined;
  return priceText(Number(trimmed));
}

function yearlySavingsPercent(monthlyRaw: string, yearlyRaw: string): number | null {
  const m = monthlyRaw.trim();
  const y = yearlyRaw.trim();
  if (!/^\d+$/.test(m) || !/^\d+$/.test(y)) return null;
  const monthly = Number(m);
  const yearly = Number(y);
  if (monthly <= 0 || yearly <= 0 || yearly >= monthly * 12) return null;
  const pct = Math.round(((monthly * 12 - yearly) / (monthly * 12)) * 100);
  return pct > 0 ? pct : null;
}

function PricesForm({ initial, onAccessLost }: { initial: ResponseOf<'getPlanPrices'>; onAccessLost: (error: unknown) => void }) {
  const [current, setCurrent] = useState(initial);
  const [form, setForm] = useState<PriceForm>(() => priceFormOf(initial));
  const [why, setWhy] = useState<Why>(newWhy);
  const [errors, setErrors] = useState<{ ticket?: string; reason?: string }>({});
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const baselineForm = priceFormOf(current);
  const isDirty = current.items.some(
    (line) => (form[lineKey(line.plan, line.cycle)] ?? '') !== (baselineForm[lineKey(line.plan, line.cycle)] ?? ''),
  );

  const plans = Array.from(new Set(current.items.map((item) => item.plan)));

  function resetChanges() {
    setForm(priceFormOf(current));
    setWhy(newWhy());
    setErrors({});
    setError(undefined);
    setSaved(false);
  }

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
      setWhy(newWhy());
      setSaved(true);
    } catch (failure) {
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
      <form onSubmit={save} noValidate className="flex flex-col gap-6 lg:col-span-7">
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Tarif Langganan per Paket</h2>
            <p className="text-xs text-muted-foreground">Masukkan nominal rupiah tanpa titik/koma. Kosongkan bila belum diatur, isi 0 untuk gratis.</p>
          </div>

          <div className="space-y-4">
            {plans.map((plan) => {
              const planItems = current.items.filter((item) => item.plan === plan);
              const monthlyItem = planItems.find((item) => item.cycle === 'bulanan');
              const yearlyItem = planItems.find((item) => item.cycle === 'tahunan');
              const savings = monthlyItem && yearlyItem
                ? yearlySavingsPercent(
                  form[lineKey(monthlyItem.plan, monthlyItem.cycle)] ?? '',
                  form[lineKey(yearlyItem.plan, yearlyItem.cycle)] ?? '',
                )
                : null;

              return (
                <div key={plan} className="rounded-xl border border-border bg-surface/50 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">{PLAN_LABELS[plan]}</h3>
                    {savings !== null && <Badge tone="success">Hemat {savings}%/tahun</Badge>}
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {planItems.map((line) => {
                      const key = lineKey(line.plan, line.cycle);
                      const rawValue = form[key] ?? '';
                      const preview = livePricePreview(rawValue);
                      return (
                        <TextField
                          subtle
                          key={key}
                          label={CYCLE_LABELS[line.cycle]}
                          inputMode="numeric"
                          autoComplete="off"
                          disabled={saving}
                          value={rawValue}
                          hint={preview ? `Pratinjau: ${preview}` : 'Gunakan angka bulat rupiah'}
                          onChange={(event) => {
                            setForm((f) => ({ ...f, [key]: event.target.value }));
                            setError(undefined);
                            setSaved(false);
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-3 border-t pt-5">
          <div>
            <h2 className="text-base font-bold text-foreground">Catatan Audit Perubahan</h2>
            <p className="text-xs text-muted-foreground">Setiap perubahan tarif wajib menyertakan nomor tiket dan alasan untuk log audit.</p>
          </div>
          <WhyFields why={why} errors={errors} disabled={saving} onChange={(patch) => setWhy((w) => ({ ...w, ...patch }))} />
        </section>

        <FormError message={error} />

        <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row sm:items-center">
            <Button type="submit" loading={saving} className="w-full sm:w-auto">
              Simpan harga
            </Button>
            {isDirty && (
              <Button
                type="button"
                variant="outline"
                className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
                disabled={saving}
                onClick={resetChanges}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Batalkan perubahan
              </Button>
            )}
          </div>
          <div className="min-h-6 sm:text-right">
            {saved ? (
              <NoticeBadge message="Harga paket tersimpan dan tercatat di audit." onDismiss={() => setSaved(false)} />
            ) : (
              <p className="text-xs text-muted-foreground">
                {isDirty ? 'Ada perubahan tarif yang belum disimpan.' : 'Tarif sudah sinkron.'}
              </p>
            )}
          </div>
        </div>
      </form>

      <aside aria-label="Ringkasan harga berlaku" className="space-y-3 lg:sticky lg:top-6 lg:col-span-5">
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="flex items-center justify-between gap-2 border-b bg-surface/80 px-5 py-3">
            <div className="flex items-center gap-2">
              <CreditCard aria-hidden className="size-4 text-primary-strong" />
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Ringkasan Harga Berlaku</p>
            </div>
            <Badge tone="neutral">{plans.length} paket</Badge>
          </div>

          <div className="divide-y p-5">
            {plans.map((plan) => {
              const planItems = current.items.filter((item) => item.plan === plan);
              return (
                <div key={plan} className="py-3 first:pt-0 last:pb-0">
                  <p className="mb-2 text-sm font-bold text-foreground">{PLAN_LABELS[plan]}</p>
                  <dl className="grid grid-cols-2 gap-3">
                    {planItems.map((line) => {
                      const key = lineKey(line.plan, line.cycle);
                      const changed = (form[key] ?? '') !== (baselineForm[key] ?? '');
                      return (
                        <div key={key} className="rounded-xl border border-border/70 bg-surface/50 px-3 py-2">
                          <dt className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
                            <span>{CYCLE_LABELS[line.cycle]}</span>
                            {changed && <span className="font-bold text-primary-strong">Diubah</span>}
                          </dt>
                          <dd className="mt-0.5 text-sm font-extrabold tabular-nums text-foreground">
                            {priceText(line.amount)}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              );
            })}
          </div>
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
  const [why, setWhy] = useState<Why>(newWhy);
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<{ ticket?: string; reason?: string }>({});
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<BankForm>) => { setForm((f) => ({ ...f, ...patch })); setError(undefined); setSaved(false); };

  const baseline = account.configured ? formOf(account) : emptyBankForm;
  const isDirty =
    form.bankName !== baseline.bankName
    || form.accountHolder !== baseline.accountHolder
    || form.accountNumber !== baseline.accountNumber
    || code.length > 0;

  function resetChanges() {
    setForm(account.configured ? formOf(account) : emptyBankForm);
    setWhy(newWhy());
    setCode('');
    setErrors({});
    setError(undefined);
    setSaved(false);
  }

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
      setWhy(newWhy());
      setSaved(true);
    } catch (failure) {
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
      <form onSubmit={save} noValidate className="flex flex-col gap-6 lg:col-span-7">
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Detail Rekening Bank</h2>
            <p className="text-xs text-muted-foreground">Rekening tujuan transfer untuk pembayaran tagihan langganan toko.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SearchDropdown
              label="Bank"
              value={form.bankName}
              disabled={saving}
              placeholder="Pilih bank"
              searchPlaceholder="Cari bank…"
              onChange={(val) => set({ bankName: val })}
              options={BANK_NAMES.map((name) => ({ value: name, label: name }))}
            />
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
        </section>

        <section className="space-y-4 border-t pt-5">
          <div>
            <h2 className="text-base font-bold text-foreground">Verifikasi Keamanan &amp; Audit</h2>
            <p className="text-xs text-muted-foreground">Perubahan rekening tercatat di log audit dan membutuhkan kode authenticator baru.</p>
          </div>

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
        </section>

        <FormError message={error} />

        <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row sm:items-center">
            <Button type="submit" loading={saving} className="w-full sm:w-auto">
              Simpan rekening
            </Button>
            {isDirty && (
              <Button
                type="button"
                variant="outline"
                className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
                disabled={saving}
                onClick={resetChanges}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Batalkan perubahan
              </Button>
            )}
          </div>
          <div className="min-h-6 sm:text-right">
            {saved ? (
              <NoticeBadge message="Rekening penerima tersimpan dan tercatat di audit." onDismiss={() => setSaved(false)} />
            ) : (
              <p className="text-xs text-muted-foreground">
                {isDirty ? 'Ada perubahan yang belum disimpan.' : 'Data rekening sudah sinkron.'}
              </p>
            )}
          </div>
        </div>
      </form>

      <aside aria-label="Rekening penerima aktif" className="space-y-3 lg:sticky lg:top-6 lg:col-span-5">
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="flex items-center justify-between gap-2 border-b bg-surface/80 px-5 py-3">
            <div className="flex items-center gap-2">
              <Landmark aria-hidden className="size-4 text-primary-strong" />
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Rekening Aktif</p>
            </div>
            <Badge tone={account.configured ? 'success' : 'neutral'}>
              {account.configured ? 'Terkonfigurasi' : 'Belum diisi'}
            </Badge>
          </div>
          <div className="p-5">
            {account.configured ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-border/70 bg-surface/50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{account.bankName}</p>
                  <p className="mt-1.5 font-mono text-lg font-extrabold tracking-wide tabular-nums text-foreground">
                    {account.accountNumberMasked}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">a.n. <strong className="text-foreground">{account.accountHolder}</strong></p>
                </div>
                <p className="text-xs text-muted-foreground">Ditampilkan ke pemilik toko saat membayar tagihan aktif.</p>
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-muted-foreground">
                Rekening belum diisi. Pemilik toko belum bisa melihat tujuan transfer tagihan.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl border bg-surface/70 p-4 text-xs leading-relaxed text-muted-foreground">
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
