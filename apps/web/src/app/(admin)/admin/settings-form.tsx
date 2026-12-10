'use client';

import { apiSchema } from '@bakulanku/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { TextAreaField } from '@/components/ui/text-area-field';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { BillingSettings } from './billing-settings';
import { isAccessLost } from './access';
import { useLoad } from '@/lib/use-load';

type Settings = { supportPhone: string | null; appName: string | null; description: string | null; picEmail: string | null };
type FieldErrors = Partial<Record<keyof Settings, string>>;

/** What the public footer and help links show. Public: no personal data belongs here. */
function ProfileForm({ initial, onAccessLost }: { initial: Settings; onAccessLost: (error: unknown) => void }) {
  const [phone, setPhone] = useState(initial.supportPhone ?? '');
  const [appName, setAppName] = useState(initial.appName ?? '');
  const [description, setDescription] = useState(initial.description ?? '');
  const [email, setEmail] = useState(initial.picEmail ?? '');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const edited = <T,>(set: (value: T) => void) => (value: T) => { set(value); setSaved(false); };

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    setFormError(undefined);
    const typed = { phone: phone.trim(), appName: appName.trim(), description: description.trim(), email: email.trim() };
    const parsed = apiSchema.platformSettingsBody.safeParse({
      supportPhone: typed.phone || null, appName: typed.appName || null, description: typed.description || null, picEmail: typed.email || null,
    });
    if (!parsed.success) {
      const errors: FieldErrors = {};
      for (const issue of parsed.error.issues) errors[issue.path[0] as keyof Settings] ??= MESSAGES[issue.path[0] as keyof Settings];
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      const result = await api.request('savePlatformSettings', { body: parsed.data });
      setPhone(result.supportPhone ?? '');
      setAppName(result.appName ?? '');
      setDescription(result.description ?? '');
      setEmail(result.picEmail ?? '');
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
      <TextField
        label="Nama aplikasi"
        hint="Tampil di footer. Kosongkan untuk memakai “BakulanKu”."
        optional
        autoComplete="off"
        maxLength={60}
        value={appName}
        error={fieldErrors.appName}
        disabled={saving}
        onChange={(event) => edited(setAppName)(event.target.value)}
      />
      <TextAreaField
        label="Deskripsi singkat (boleh dikosongkan)"
        hint="Satu atau dua kalimat di footer, 10 sampai 200 huruf. Kosongkan untuk memakai kalimat bawaan."
        maxLength={200}
        value={description}
        error={fieldErrors.description}
        disabled={saving}
        onChange={(event) => edited(setDescription)(event.target.value)}
      />
      <TextField
        label="Email PIC"
        hint="Alamat email penanggung jawab untuk pertanyaan. Tampil ke semua pengunjung: pakai email kerja, bukan pribadi."
        type="email"
        inputMode="email"
        autoComplete="off"
        optional
        maxLength={120}
        value={email}
        error={fieldErrors.picEmail}
        disabled={saving}
        onChange={(event) => edited(setEmail)(event.target.value)}
      />
      <PhoneField
        label="Nomor WhatsApp PIC"
        hint="Dipakai untuk tombol “Chat WhatsApp”, “Daftar lewat WhatsApp”, dan bantuan. Kosongkan untuk menyembunyikannya."
        autoComplete="off"
        optional
        value={phone}
        error={fieldErrors.supportPhone}
        disabled={saving}
        onChange={(event) => edited(setPhone)(event.target.value)}
      />
      <FormError message={formError} />
      <Button type="submit" loading={saving}>Simpan</Button>
      <p role="status" className="font-semibold">{saved && 'Tersimpan.'}</p>
    </form>
  );
}

const MESSAGES: Record<keyof Settings, string> = {
  supportPhone: 'Nomor WhatsApp tidak valid',
  appName: 'Nama aplikasi 2 sampai 60 huruf',
  description: 'Deskripsi 10 sampai 200 huruf',
  picEmail: 'Alamat email tidak valid',
};

export function SettingsForm({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const { data, error, loading, reload } = useLoad(() => api.request('getPlatformSettings'), 'platform-settings');
  const accessLost = isAccessLost(error);
  useEffect(() => { if (accessLost) onAccessLost(error); }, [accessLost, error, onAccessLost]);

  if (data) return <><ProfileForm initial={data} onAccessLost={onAccessLost} /><BillingSettings onAccessLost={onAccessLost} /></>;
  if (error && !accessLost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat pengaturan…" />;
}
