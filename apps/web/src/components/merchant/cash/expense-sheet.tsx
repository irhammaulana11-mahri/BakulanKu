'use client';

import { Droplets, MoreHorizontal, Package, Receipt, ShoppingBag, Smartphone, Store, Truck, Wrench, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { FieldError, RupiahField } from '@/components/ui/form-controls';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, newIdempotencyKey } from '@/lib/api';
import {
  EXPENSE_CATEGORY_OPTIONS,
  EXPENSE_CHANNEL_OPTIONS,
  buildExpenseBody,
  todayIsoDate,
  validateExpenseForm,
  type ExpenseCategory,
  type ExpenseFormErrors,
  type ExpenseFormValues,
} from '@/lib/merchant/cash';
import { useHydrated } from '@/lib/use-hydrated';
import { cn } from '@/lib/utils';

const CATEGORY_ICONS: Record<ExpenseCategory, LucideIcon> = {
  kulakan: ShoppingBag,
  transport: Truck,
  retribusi: Receipt,
  sewa_lapak: Store,
  listrik_air: Droplets,
  kemasan: Package,
  perawatan: Wrench,
  pulsa_internet: Smartphone,
  lainnya: MoreHorizontal,
};

interface ExpenseSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  defaultDate: string;
  onCreated: (savedDate: string) => void;
}

export function ExpenseSheet({ open, onOpenChange, storeId, defaultDate, onCreated }: ExpenseSheetProps) {
  const hydrated = useHydrated();
  const formId = useId();
  const today = todayIsoDate();
  const [form, setForm] = useState<ExpenseFormValues>({
    category: '',
    amount: null,
    note: '',
    date: defaultDate,
    channel: 'tunai',
  });
  const [errors, setErrors] = useState<ExpenseFormErrors>({});
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (open) {
      idempotencyKeyRef.current = null;
      setForm({ category: '', amount: null, note: '', date: defaultDate, channel: 'tunai' });
      setErrors({});
      setSubmitError(null);
    }
  }, [open, defaultDate]);

  function update<K extends keyof ExpenseFormValues>(key: K, value: ExpenseFormValues[K]) {
    idempotencyKeyRef.current = null;
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key as keyof ExpenseFormErrors];
      return next;
    });
    setSubmitError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validateExpenseForm(form, today);
    if (Object.keys(checked).length > 0) {
      setErrors(checked);
      return;
    }

    setErrors({});
    setSubmitError(null);
    setSubmitting(true);
    const idempotencyKey = (idempotencyKeyRef.current ??= newIdempotencyKey());
    try {
      const created = await api.request('createExpense', {
        params: { storeId },
        body: buildExpenseBody(form, today),
        idempotencyKey,
      });
      idempotencyKeyRef.current = null;
      onCreated(created.date);
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !submitting && onOpenChange(next)}
      title="Catat pengeluaran"
      subtitle="Otomatis tercatat sebagai uang keluar di buku kas."
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
            className="border border-border bg-card text-foreground hover:bg-surface"
          >
            Batal
          </Button>
          <Button
            type="submit"
            form={formId}
            loading={submitting}
            disabled={!hydrated}
          >
            Simpan pengeluaran
          </Button>
        </div>
      )}
    >
      <form id={formId} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-bold text-foreground">Kategori</legend>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {EXPENSE_CATEGORY_OPTIONS.map(({ value, label }) => {
              const Icon = CATEGORY_ICONS[value];
              const selected = form.category === value;
              return (
                <label
                  key={value}
                  className={cn(
                    'relative flex min-h-14 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition-colors',
                    'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                    selected
                      ? 'border-primary bg-primary-soft/80 font-bold text-primary-strong shadow-xs'
                      : 'border-border bg-surface/60 font-semibold text-foreground hover:bg-card',
                  )}
                >
                  <Icon
                    aria-hidden
                    className={cn('size-4 shrink-0', selected ? 'text-primary-strong' : 'text-muted-foreground')}
                  />
                  <span className="truncate">{label}</span>
                  <input
                    type="radio"
                    name="expense-category"
                    value={value}
                    checked={selected}
                    onChange={() => update('category', value)}
                    className="absolute inset-0 cursor-pointer appearance-none rounded-xl opacity-0"
                  />
                </label>
              );
            })}
          </div>
          <FieldError>{errors.category}</FieldError>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-bold text-foreground">Dibayar dari</legend>
          <div className="grid grid-cols-2 gap-2.5">
            {EXPENSE_CHANNEL_OPTIONS.map(({ value, label, hint }) => {
              const selected = form.channel === value;
              return (
                <label
                  key={value}
                  className={cn(
                    'relative flex min-h-14 cursor-pointer flex-col justify-center rounded-xl border px-3 py-2 text-sm transition-colors',
                    'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                    selected
                      ? 'border-primary bg-primary-soft/80 text-primary-strong shadow-xs'
                      : 'border-border bg-surface/60 text-foreground hover:bg-card',
                  )}
                >
                  <span className="font-bold">{label}</span>
                  <span className="text-xs text-muted-foreground">{hint}</span>
                  <input
                    type="radio"
                    name="expense-channel"
                    value={value}
                    checked={selected}
                    onChange={() => update('channel', value)}
                    className="absolute inset-0 cursor-pointer appearance-none rounded-xl opacity-0"
                  />
                </label>
              );
            })}
          </div>
        </fieldset>

        <RupiahField
          label="Nominal pengeluaran"
          value={form.amount}
          onChange={(value) => update('amount', value)}
          error={errors.amount}
        />

        <TextField
          subtle
          label="Catatan"
          optional
          placeholder="Contoh: Beli kantong plastik"
          value={form.note}
          onChange={(event) => update('note', event.target.value)}
          error={errors.note}
        />

        <TextField
          subtle
          type="date"
          label="Tanggal"
          max={today}
          value={form.date}
          onChange={(event) => update('date', event.target.value)}
          error={errors.date}
        />

        {submitError ? <FormError message={errorMessage(submitError)} /> : null}
      </form>
    </PreviewDrawer>
  );
}
