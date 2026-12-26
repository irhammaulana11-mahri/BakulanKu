'use client';

import { apiSchema, waProviderDefinition, type WaProviderId } from '@bakulanku/shared';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { type List, type Gateway } from './wa-gateways-shared';

type FieldErrors = Partial<Record<'baseUrl' | 'sessionId' | 'apiKey' | 'timeoutMs', string>>;

/** The address Wazap is offered with. StarSender's own address is filled in by the server when the field is left empty. */
const WAZAP_ADDRESS = 'https://api-wazap.bolinggo.org/api/v1';

export function KeyedForm({ gateway, provider, busy, setBusy, onList }: {
  gateway: Gateway; provider: WaProviderId; busy: 'save' | 'test' | 'switch' | undefined;
  setBusy: (kind: 'save', work: () => Promise<void>) => Promise<void>; onList: (list: List) => void;
}) {
  const definition = waProviderDefinition(provider);
  const addressField = definition.fields.find((field) => field.key === 'baseUrl');
  const sessionField = definition.fields.find((field) => field.key === 'sessionId');
  const needsSession = sessionField !== undefined;
  const [baseUrl, setBaseUrl] = useState(gateway.baseUrl ?? (provider === 'wazap' ? WAZAP_ADDRESS : ''));
  const [sessionId, setSessionId] = useState(gateway.sessionId ?? '');
  const [apiKey, setApiKey] = useState('');
  const [seconds, setSeconds] = useState(String((gateway.timeoutMs ?? 15000) / 1000));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saved, setSaved] = useState(false);
  const edited = (set: (value: string) => void) => (value: string) => { set(value); setSaved(false); };

  function submit(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    const timeoutMs = Math.round(Number(seconds) * 1000);
    const address = baseUrl.trim();
    const parsed = apiSchema.waGatewayBody.safeParse({
      ...(address && { baseUrl: address }),
      ...(needsSession && { sessionId: sessionId.trim() }),
      timeoutMs: Number.isFinite(timeoutMs) ? timeoutMs : 0,
      ...(apiKey.trim() && { apiKey: apiKey.trim() }),
    });
    const next: FieldErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof FieldErrors;
        next[field] ??= field === 'timeoutMs' ? 'Batas waktu 1 sampai 60 detik' : issue.message;
      }
    }
    if (addressField?.required && !address) next.baseUrl ??= 'Isi alamat API';
    if (needsSession && !sessionId.trim()) next.sessionId ??= `Isi ${sessionField?.label ?? 'ID sesi'}`;
    if (!gateway.keySet && !apiKey.trim()) next.apiKey ??= 'Isi kunci API untuk pengaturan pertama';
    setErrors(next);
    if (!parsed.success || Object.keys(next).length > 0) return;
    void setBusy('save', async () => {
      onList(await api.request('saveWaGateway', { params: { gatewayId: provider }, body: parsed.data }));
      setApiKey('');
      setSaved(true);
    });
  }

  const saving = busy === 'save';
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {addressField && (
        <TextField
          subtle
          label={addressField.label}
          hint={`Diawali https://, tanpa kata sandi. ${addressField.hint}`}
          inputMode="url" autoComplete="off" maxLength={190} placeholder={addressField.placeholder}
          value={baseUrl} error={errors.baseUrl} disabled={saving}
          onChange={(event) => edited(setBaseUrl)(event.target.value)}
        />
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {needsSession && (
          <TextField
            subtle
            label={sessionField!.label}
            hint={provider === 'wazap' ? 'Sesi WhatsApp yang tersambung di Wazap.' : sessionField!.hint}
            autoComplete="off" maxLength={64}
            value={sessionId} error={errors.sessionId} disabled={saving}
            onChange={(event) => edited(setSessionId)(event.target.value)}
          />
        )}
        <TextField
          subtle
          label="Batas waktu (detik)"
          type="number" inputMode="numeric" min={1} max={60}
          hint="Bawaan 15 detik sebelum dianggap gagal."
          value={seconds} error={errors.timeoutMs} disabled={saving}
          onChange={(event) => edited(setSeconds)(event.target.value)}
        />
      </div>

      <TextField
        subtle
        label={definition.secretLabel}
        type="password" autoComplete="new-password" maxLength={256}
        hint={gateway.keySet
          ? `Sudah tersimpan dan tidak dapat ditampilkan lagi. Kosongkan bila tidak diganti. ${definition.secretHint}`
          : `${definition.secretHint} Disimpan tersegel dan tidak bisa dibaca lagi.`}
        value={apiKey} error={errors.apiKey} disabled={saving}
        onChange={(event) => edited(setApiKey)(event.target.value)}
      />

      <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p role="status" className={cn('text-xs', saved ? 'font-bold text-success-strong' : 'text-muted-foreground')}>
          {saved
            ? 'Tersimpan. Lanjutkan uji kirim sebelum mengaktifkan gateway.'
            : 'Mengubah pengaturan akan menonaktifkan gateway sampai diuji kembali.'}
        </p>
        <Button type="submit" className="w-full shrink-0 sm:w-auto" loading={saving} disabled={busy !== undefined && !saving}>
          Simpan pengaturan
        </Button>
      </div>
    </form>
  );
}
