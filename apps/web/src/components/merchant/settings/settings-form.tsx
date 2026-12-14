'use client';

import { Clock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { SwitchField } from '@/components/ui/form-controls';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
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

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
      <NoticeBadge message={saved ? 'Pengaturan pesanan & jam buka disimpan.' : undefined} onDismiss={() => setSaved(false)} />

      <div className="flex items-start gap-3 border-b pb-3.5">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
        >
          <Clock className="size-5" />
        </span>
        <div>
          <h3 className="text-base font-extrabold">Pesanan &amp; Jam Buka</h3>
          <p className="text-xs text-muted-foreground">
            Atur penerimaan pesanan online, konfirmasi otomatis, dan jadwal buka lapak.
          </p>
        </div>
      </div>

      <SwitchField
        label="Terima pesanan online"
        description="Matikan saat libur. Halaman toko tetap bisa dilihat."
        checked={form.acceptsOnlineOrders}
        onChange={(acceptsOnlineOrders) => change({ acceptsOnlineOrders })}
      />
      <SwitchField
        label="Terima otomatis"
        description="Pesanan barang kemasan yang stoknya cukup langsung diterima."
        checked={form.autoAccept}
        onChange={(autoAccept) => change({ autoAccept })}
      />
      <SwitchField
        label="Tampil di pencarian lapak"
        description="Pembeli bisa menemukan toko Anda lewat menu Cari lapak. Bila dimatikan, toko tetap bisa dibuka lewat link."
        checked={form.searchable}
        onChange={(searchable) => change({ searchable })}
      />
      <SwitchField
        label="Tampilkan jam buka"
        checked={form.showHours}
        onChange={(showHours) => change({ showHours })}
      />

      {form.showHours && (
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface/50 p-4">
          <fieldset>
            <legend className="mb-2 text-sm font-bold text-foreground">Hari buka</legend>
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7 sm:gap-2">
              {DAYS.map((name, index) => {
                const day = index + 1;
                const on = form.days.includes(day);
                return (
                  <label
                    key={name}
                    className={cn(
                      'relative flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-xl border text-xs font-bold transition-colors sm:text-sm',
                      'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                      on
                        ? 'border-primary bg-primary-soft/80 text-primary-strong shadow-xs'
                        : 'border-border bg-card text-foreground hover:bg-surface',
                    )}
                  >
                    <input
                      type="checkbox"
                      aria-label={name}
                      checked={on}
                      onChange={() => change({ days: on ? form.days.filter((d) => d !== day) : [...form.days, day] })}
                      className="absolute -inset-px cursor-pointer appearance-none rounded-xl opacity-0"
                    />
                    {name}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              subtle
              type="time"
              label="Buka jam"
              value={form.open}
              onChange={(event) => change({ open: event.target.value })}
            />
            <TextField
              subtle
              type="time"
              label="Tutup jam"
              value={form.close}
              onChange={(event) => change({ close: event.target.value })}
            />
          </div>
        </div>
      )}

      <FormError message={error} />

      <div className="flex justify-end border-t pt-3">
        <Button type="submit" loading={sending}>Simpan pengaturan</Button>
      </div>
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
