'use client';

import { useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { FieldShell, inputClass, SwitchField } from '@/components/ui/form-controls';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { DAYS, settingsBody, settingsForm, type Settings, type SettingsForm as Form } from '@/lib/store/settings';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';

function Fields({ settings }: { settings: Settings }) {
  const { store } = useMerchantStore();
  const [form, setForm] = useState(() => settingsForm(settings));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  function change(values: Partial<Form>) {
    setForm((now) => ({ ...now, ...values }));
    setError('');
    setSaved(false);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const result = settingsBody(form);
    if ('error' in result) return setError(result.error);
    setSending(true);
    setError('');
    try {
      await api.request('updateSettings', { params: { storeId: store.storeId }, body: result.body });
      setSaved(true);
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setSending(false);
  }

  const time = (label: string, value: string, key: 'open' | 'close') => (
    <FieldShell label={label} className="flex-1">
      {({ id }) => (
        <input id={id} type="time" value={value} onChange={(event) => change({ [key]: event.target.value })} className={inputClass} />
      )}
    </FieldShell>
  );

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-3">
      <SwitchField label="Terima pesanan online" description="Matikan saat libur. Halaman toko tetap bisa dilihat."
        checked={form.acceptsOnlineOrders} onChange={(acceptsOnlineOrders) => change({ acceptsOnlineOrders })} />
      <SwitchField label="Terima otomatis" description="Pesanan barang kemasan yang stoknya cukup langsung diterima."
        checked={form.autoAccept} onChange={(autoAccept) => change({ autoAccept })} />
      <SwitchField label="Tampilkan jam buka" checked={form.showHours} onChange={(showHours) => change({ showHours })} />
      {form.showHours && (
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-3">
          <fieldset>
            <legend className="mb-1.5 font-semibold">Hari buka</legend>
            <div className="grid grid-cols-4 gap-2">
              {DAYS.map((name, index) => {
                const day = index + 1;
                const on = form.days.includes(day);
                return (
                  <label key={name} className={cn(
                    'relative flex min-h-12 items-center justify-center rounded-full border-2 font-bold',
                    'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                    on ? 'border-foreground bg-foreground text-background' : 'border-muted-foreground bg-card text-foreground',
                  )}>
                    <input type="checkbox" checked={on}
                      onChange={() => change({ days: on ? form.days.filter((d) => d !== day) : [...form.days, day] })}
                      className="absolute -inset-0.5 cursor-pointer appearance-none rounded-full opacity-0" />
                    {name}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="flex gap-3">
            {time('Buka jam', form.open, 'open')}
            {time('Tutup jam', form.close, 'close')}
          </div>
        </div>
      )}
      <FormError message={error} />
      {saved && <p role="status" className="rounded-lg bg-success-soft p-3 font-semibold text-success-strong">Pengaturan disimpan.</p>}
      <Button type="submit" size="lg" loading={sending}>Simpan pengaturan</Button>
    </form>
  );
}

export function SettingsForm() {
  const { store } = useMerchantStore();
  const settings = useLoad((signal) => api.request('getSettings', { params: { storeId: store.storeId }, signal }), store.storeId);
  if (settings.data) return <Fields key={store.storeId} settings={settings.data} />;
  if (settings.error) return <ErrorBlock error={settings.error} onRetry={settings.reload} retrying={settings.loading} />;
  return <StatusBlock kind="loading" title="Memuat pengaturan…" />;
}
