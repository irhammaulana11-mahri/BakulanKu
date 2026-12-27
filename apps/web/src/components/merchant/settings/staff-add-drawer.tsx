'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { emptyStaffForm, staffBody, type StaffForm, type StaffMember } from '@/lib/store/staff';
import { useMerchantStore } from '../merchant-store';
import { Switches } from './staff-switches';

export function AddStaffDrawer({
  open,
  onOpenChange,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: (member: StaffMember) => void;
}) {
  const { store } = useMerchantStore();
  const formId = useId();
  const [form, setForm] = useState<StaffForm>(emptyStaffForm);
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(emptyStaffForm);
      setErrors({});
      setError('');
    }
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setError('');
    const result = staffBody(form);
    if ('error' in result) return setErrors({ [result.field]: result.error });
    setErrors({});
    setSending(true);
    try {
      const member = await api.request('addStaff', { params: { storeId: store.storeId }, body: result.body });
      onAdded(member);
      onOpenChange(false);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={(next) => !sending && onOpenChange(next)}
      title="Tambah karyawan"
      subtitle="Karyawan masuk menggunakan nomor WhatsApp yang didaftarkan."
      footer={(
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="ghost"
            disabled={sending}
            onClick={() => onOpenChange(false)}
            className="border border-border bg-card text-foreground hover:bg-surface"
          >
            Batal
          </Button>
          <Button type="submit" form={formId} loading={sending}>
            Tambah karyawan
          </Button>
        </div>
      )}
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextField
          subtle
          label="Nama karyawan"
          value={form.name}
          autoComplete="off"
          error={errors.name}
          onChange={(event) => {
            setForm({ ...form, name: event.target.value });
            setErrors({});
            setError('');
          }}
        />
        <TextField
          subtle
          label="Nomor WhatsApp"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={form.phone}
          error={errors.phone}
          hint="Karyawan masuk dengan nomor ini, memakai kode yang dikirim lewat WhatsApp. Kami kirim pesan undangan ke nomor itu."
          onChange={(event) => {
            setForm({ ...form, phone: event.target.value });
            setErrors({});
            setError('');
          }}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-bold text-foreground">Izin tambahan</legend>
          <p className="text-xs text-muted-foreground">
            Melihat dan memproses pesanan sudah termasuk. Batalkan pesanan, koreksi kas, dan rekening hanya untuk pemilik.
          </p>
          <Switches grants={form.grants} onChange={(grants) => setForm({ ...form, grants })} />
        </fieldset>
        <p className="rounded-xl bg-surface p-3 text-xs text-muted-foreground">
          Menambah karyawan meminta verifikasi kode WhatsApp.
        </p>
        <FormError message={error} />
      </form>
    </PreviewDrawer>
  );
}
