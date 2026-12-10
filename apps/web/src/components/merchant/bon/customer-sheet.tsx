'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { RupiahField } from '@/components/ui/form-controls';
import { Sheet } from '@/components/ui/sheet';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { buildCustomerBody, hasCustomerErrors, validateCustomer, type CustomerErrors, type CustomerForm } from '@/lib/merchant/bon';

interface Props { open: boolean; onOpenChange: (open: boolean) => void; storeId: string; onSaved: (customerId: string) => void }

const blank = (): CustomerForm => ({ name: '', phone: '', creditLimit: null });

export function CustomerSheet({ open, onOpenChange, storeId, onSaved }: Props) {
  const formId = useId();
  const [form, setForm] = useState<CustomerForm>(blank);
  const [errors, setErrors] = useState<CustomerErrors>({});
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) { setForm(blank()); setErrors({}); setSubmitError(null); }
  }, [open]);

  const change = (next: CustomerForm) => { setForm(next); setSubmitError(null); };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = validateCustomer(form);
    setErrors(checked);
    if (hasCustomerErrors(checked) || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const saved = await api.request('addCustomer', { params: { storeId }, body: buildCustomerBody(form) });
      onSaved(saved.id);
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={(next) => !submitting && onOpenChange(next)} title="Tambah pelanggan"
      description="Catat siapa saja yang boleh bon. Nomor WhatsApp dipakai untuk pengingat bon; tanpa nomor, pengingat tidak dikirim."
      footer={<Button type="submit" form={formId} size="lg" className="w-full" loading={submitting}>Simpan pelanggan</Button>}>
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextField label="Nama" placeholder="Contoh: Bu Rina" value={form.name} error={errors.name} maxLength={100}
          onChange={(event) => change({ ...form, name: event.target.value })} />
        <TextField label="Nomor WhatsApp" optional type="tel" inputMode="tel" autoComplete="off" placeholder="081234567890" value={form.phone} error={errors.phone}
          onChange={(event) => change({ ...form, phone: event.target.value })} />
        <RupiahField label="Batas bon (boleh kosong)" hint="Paling banyak berapa yang boleh dibon sekaligus. Kosong berarti tanpa batas."
          value={form.creditLimit} error={errors.creditLimit} onChange={(value) => change({ ...form, creditLimit: value })} />
        {submitError ? <FormError message={errorMessage(submitError)} /> : null}
      </form>
    </Sheet>
  );
}
