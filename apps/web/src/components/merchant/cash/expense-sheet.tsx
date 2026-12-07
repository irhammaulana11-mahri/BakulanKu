'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { ChoiceChips, RupiahField } from '@/components/ui/form-controls';
import { Sheet } from '@/components/ui/sheet';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, newIdempotencyKey } from '@/lib/api';
import {
  EXPENSE_CATEGORY_OPTIONS,
  buildExpenseBody,
  todayIsoDate,
  validateExpenseForm,
  type ExpenseFormErrors,
  type ExpenseFormValues,
} from '@/lib/merchant/cash';
import { useHydrated } from '@/lib/use-hydrated';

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
  });
  const [errors, setErrors] = useState<ExpenseFormErrors>({});
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (open) {
      idempotencyKeyRef.current = null;
      setForm({ category: '', amount: null, note: '', date: defaultDate });
      setErrors({});
      setSubmitError(null);
    }
  }, [open, defaultDate]);

  function update<K extends keyof ExpenseFormValues>(key: K, value: ExpenseFormValues[K]) {
    idempotencyKeyRef.current = null;
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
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
    <Sheet
      open={open}
      onOpenChange={(next) => !submitting && onOpenChange(next)}
      title="Catat pengeluaran"
      description="Otomatis tercatat sebagai uang keluar di buku kas."
      footer={(
        <Button
          type="submit"
          form={formId}
          size="lg"
          className="w-full"
          loading={submitting}
          disabled={!hydrated}
        >
          Simpan pengeluaran
        </Button>
      )}
    >
      <form id={formId} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <ChoiceChips
          legend="Kategori"
          name="expense-category"
          options={EXPENSE_CATEGORY_OPTIONS}
          value={form.category}
          onChange={(value) => update('category', value)}
          error={errors.category}
        />

        <RupiahField
          label="Nominal pengeluaran"
          value={form.amount}
          onChange={(value) => update('amount', value)}
          error={errors.amount}
        />

        <TextField
          label="Catatan"
          optional
          placeholder="Contoh: Beli kantong plastik"
          value={form.note}
          onChange={(event) => update('note', event.target.value)}
          error={errors.note}
        />

        <TextField
          type="date"
          label="Tanggal"
          max={today}
          value={form.date}
          onChange={(event) => update('date', event.target.value)}
          error={errors.date}
        />

        {submitError ? <FormError message={errorMessage(submitError)} /> : null}
      </form>
    </Sheet>
  );
}
