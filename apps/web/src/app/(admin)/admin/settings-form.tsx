'use client';

import { phoneSchema } from '@bakulanku/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { PhoneField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { BillingSettings } from './billing-settings';
import { isAccessLost } from './access';
import { useLoad } from '@/lib/use-load';

function SupportPhoneForm({ initial, onAccessLost }: { initial: string; onAccessLost: (error: unknown) => void }) {
  const [value, setValue] = useState(initial);
  const [fieldError, setFieldError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    setFormError(undefined);
    const typed = value.trim();
    const parsed = phoneSchema.nullable().safeParse(typed || null);
    setFieldError(parsed.success ? undefined : 'Nomor WhatsApp tidak valid');
    if (!parsed.success) return;
    setSaving(true);
    try {
      const { supportPhone } = await api.request('savePlatformSettings', { body: { supportPhone: parsed.data } });
      setValue(supportPhone ?? '');
      setSaved(true);
    } catch (error) {
      if (isAccessLost(error)) onAccessLost(error);
      else setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4">
      <PhoneField
        label="Nomor WhatsApp bantuan"
        hint="Dipakai untuk “Daftar lewat WhatsApp” dan bantuan. Kosongkan untuk menyembunyikannya."
        autoComplete="off"
        optional
        value={value}
        error={fieldError}
        disabled={saving}
        onChange={(event) => { setValue(event.target.value); setSaved(false); }}
      />
      <FormError message={formError} />
      <Button type="submit" loading={saving}>Simpan</Button>
      <p role="status" className="font-semibold">{saved && 'Tersimpan.'}</p>
    </form>
  );
}

export function SettingsForm({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const { data, error, loading, reload } = useLoad(() => api.request('getPlatformSettings'), 'platform-settings');
  const accessLost = isAccessLost(error);
  useEffect(() => { if (accessLost) onAccessLost(error); }, [accessLost, error, onAccessLost]);

  if (data) return <><SupportPhoneForm initial={data.supportPhone ?? ''} onAccessLost={onAccessLost} /><BillingSettings onAccessLost={onAccessLost} /></>;
  if (error && !accessLost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat pengaturan…" />;
}
