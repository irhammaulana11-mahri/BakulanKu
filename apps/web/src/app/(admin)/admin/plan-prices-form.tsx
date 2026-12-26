'use client';

import { PLAN_LABELS } from '@bakulanku/shared';
import { RotateCcw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { WhyFields } from '@/components/admin/billing-sheets';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { lineKey, newWhy, priceBody, priceFormOf, priceText, whyErrors, type PriceForm, type Why } from '@/lib/admin/billing';
import { CYCLE_LABELS } from '@/lib/admin/subscription-form';
import { isAccessLost } from './access';
import { PriceSummaryAside } from './plan-price-summary';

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

export function PricesForm({ initial, onAccessLost }: { initial: ResponseOf<'getPlanPrices'>; onAccessLost: (error: unknown) => void }) {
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

      <PriceSummaryAside current={current} form={form} baselineForm={baselineForm} plans={plans} />
    </div>
  );
}
