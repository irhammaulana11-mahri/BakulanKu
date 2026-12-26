'use client';

import { waProviderDefinition, type WaProviderId } from '@bakulanku/shared';
import { MessageSquare } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldShell } from '@/components/ui/form-controls';
import { SelectField } from '@/components/ui/select-field';
import { api, errorMessage } from '@/lib/api';
import { emptyWaForm, waBody, waFormOf, WA_PROVIDER_OPTIONS, type WaForm, type WaSettings } from '@/lib/store/wa-settings';
import { useMerchantStore } from '../merchant-store';
import { subtleInput } from './wa-settings-shared';

export function Editor({ settings, onSaved, onCancel }: { settings: WaSettings; onSaved: (next: WaSettings) => void; onCancel: () => void }) {
  const { store } = useMerchantStore();
  const [form, setForm] = useState<WaForm>(() => (settings.configured ? waFormOf(settings) : emptyWaForm));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  // The button that opened the form is gone: keyboard and screen reader users land on the first field.
  useEffect(() => { formRef.current?.querySelector<HTMLElement>('select, input')?.focus(); }, []);
  const change = (values: Partial<WaForm>) => { setForm((now) => ({ ...now, ...values })); setError(''); };

  async function save(event: FormEvent) {
    event.preventDefault();
    const result = waBody(form);
    if ('error' in result) return setError(result.error);
    setSending(true);
    setError('');
    let next: WaSettings | undefined;
    try {
      // If a code is needed, the api client asks for it and sends this same request again.
      next = await api.request('changeWaSettings', { params: { storeId: store.storeId }, body: result.body });
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setSending(false);
    if (next) onSaved(next);
  }

  const definition = waProviderDefinition(form.provider);
  const addressField = definition.fields.find((field) => field.key === 'baseUrl');
  const sessionField = definition.fields.find((field) => field.key === 'sessionId');
  const needsSession = sessionField !== undefined;
  // Changing the gateway keeps what was typed for the others, but only what this gateway uses is sent.
  const switchProvider = (value: string) => change({ provider: value as WaProviderId });

  return (
    <form ref={formRef} onSubmit={save} noValidate className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare aria-hidden className="size-4 text-primary-strong" />
          <h3 className="text-base font-extrabold">
            {settings.configured ? 'Ganti Sesi WhatsApp Lapak' : 'Pasang WhatsApp Lapak'}
          </h3>
        </div>
        <Badge tone="outline">{definition.label}</Badge>
      </div>

      <SelectField label="Layanan WhatsApp" value={form.provider} onChange={(event) => switchProvider(event.target.value)}>
        {WA_PROVIDER_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </SelectField>

      {needsSession && (
        <FieldShell
          label={`${sessionField!.label} ${definition.label}`}
          hint={form.provider === 'wazap' ? `Ada di dashboard ${definition.label}, di sesi WhatsApp lapak Anda.` : sessionField!.hint}
        >
          {({ id, describedBy }) => (
            <input
              id={id}
              type="text"
              aria-describedby={describedBy}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              value={form.sessionId}
              onChange={(event) => change({ sessionId: event.target.value })}
              className={subtleInput}
            />
          )}
        </FieldShell>
      )}

      <FieldShell
        label={`${definition.secretLabel} ${definition.label}`}
        hint={settings.configured ? `Ketik ulang kunci API. Kunci lama tidak bisa ditampilkan lagi. ${definition.secretHint}` : `${definition.secretHint} Kunci disimpan terenkripsi dan tidak bisa dilihat lagi, termasuk oleh Anda.`}
      >
        {({ id, describedBy }) => (
          <input
            id={id}
            type="password"
            aria-describedby={describedBy}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={form.apiKey}
            onChange={(event) => change({ apiKey: event.target.value })}
            className={subtleInput}
          />
        )}
      </FieldShell>

      <div className={addressField ? 'grid grid-cols-1 gap-4 sm:grid-cols-2' : ''}>
        {addressField && (
          <FieldShell
            label="Alamat API (opsional)"
            hint={form.provider === 'wazap' ? 'Kosongkan untuk memakai server Wazap bawaan BakulanKu.' : `Diawali https://. ${addressField.hint}`}
          >
            {({ id, describedBy }) => (
              <input
                id={id}
                type="url"
                inputMode="url"
                aria-describedby={describedBy}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={190}
                placeholder={addressField.placeholder}
                value={form.baseUrl}
                onChange={(event) => change({ baseUrl: event.target.value })}
                className={subtleInput}
              />
            )}
          </FieldShell>
        )}

        <FieldShell
          label="Batas waktu tunggu (detik)"
          hint="Kosongkan untuk memakai bawaan 15 detik."
        >
          {({ id, describedBy }) => (
            <input
              id={id}
              type="text"
              inputMode="numeric"
              aria-describedby={describedBy}
              autoComplete="off"
              placeholder="15"
              value={form.seconds}
              onChange={(event) => change({ seconds: event.target.value })}
              className={subtleInput}
            />
          )}
        </FieldShell>
      </div>

      <p className="rounded-xl bg-surface p-3 text-xs leading-relaxed text-muted-foreground">
        Menyimpan pengaturan ini meminta kode verifikasi WhatsApp. Setelah tersimpan, lakukan uji kirim terlebih dahulu sebelum dipakai mengirim pesan ke pembeli.
      </p>

      <FormError message={error} />

      <div className="grid grid-cols-2 gap-2.5 pt-1 sm:flex sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>Batal</Button>
        <Button type="submit" loading={sending}>Simpan sesi</Button>
      </div>
    </form>
  );
}
