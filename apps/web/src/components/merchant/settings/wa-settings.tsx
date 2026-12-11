'use client';

import { waProviderDefinition, type WaProviderId } from '@bakulanku/shared';
import { MessageSquare, Send, Settings2, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldShell, inputClass } from '@/components/ui/form-controls';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { SelectField } from '@/components/ui/select-field';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import {
  emptyWaForm, testFinished, waBody, waFormOf, WA_PROVIDER_OPTIONS, WA_STATUS_EXPLANATION, WA_STATUS_LABEL, type WaForm, type WaSettings,
} from '@/lib/store/wa-settings';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';

const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const POLL_MS = 2_000;
const POLL_TRIES = 15;

const providerName = (id: WaProviderId | null) => waProviderDefinition(id ?? 'wazap').label;
/** The host of an address the store typed, for the summary: the path and the rest are not needed to see where messages go. */
const hostOf = (address: string) => { try { return new URL(address).host; } catch { return address; } };

const subtleInput = cn(inputClass, 'rounded-xl px-3.5 text-sm');

function Editor({ settings, onSaved, onCancel }: { settings: WaSettings; onSaved: (next: WaSettings) => void; onCancel: () => void }) {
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

type Test = { kind: 'idle' } | { kind: 'running' } | { kind: 'done' } | { kind: 'slow' } | { kind: 'error'; message: string };

function Summary({ initial, canTest, canChange }: { initial: WaSettings; canTest: boolean; canChange: boolean }) {
  const { store } = useMerchantStore();
  const [data, setData] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [confirmingRelease, setConfirmingRelease] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [notice, setNotice] = useState('');
  const [test, setTest] = useState<Test>({ kind: 'idle' });
  const [actionError, setActionError] = useState('');
  const top = useRef<HTMLDivElement>(null);
  const leftEditor = useRef(false);
  // One controller for every look at the result: leaving the screen, replacing or releasing the session stops the polling.
  const polling = useRef<AbortController | null>(null);
  useEffect(() => () => polling.current?.abort(), []);
  // Back from the form: put focus on the summary, so it does not fall to the top of the page.
  useEffect(() => { if (!editing && leftEditor.current) top.current?.focus(); }, [editing]);

  async function runTest() {
    const before = data;
    polling.current?.abort();
    const controller = new AbortController();
    polling.current = controller;
    const { signal } = controller;
    setNotice('');
    setActionError('');
    setTest({ kind: 'running' });
    try {
      await api.request('testWaSettings', { params: { storeId: store.storeId }, signal });
    } catch (failure) {
      if (signal.aborted) return;
      return setTest({ kind: 'error', message: errorMessage(failure) });
    }
    // The worker sends the message and records the result; the answer only says it was queued.
    for (let attempt = 0; attempt < POLL_TRIES; attempt += 1) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, POLL_MS);
        signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
      });
      if (signal.aborted) return;
      try {
        const now = await api.request('getWaSettings', { params: { storeId: store.storeId }, signal });
        if (signal.aborted) return;
        setData(now);
        if (testFinished(before, now)) return setTest({ kind: 'done' });
      } catch {
        // A single missed look is fine; the next one tries again.
      }
    }
    if (!signal.aborted) setTest({ kind: 'slow' });
  }

  async function release() {
    polling.current?.abort();
    setReleasing(true);
    setActionError('');
    try {
      // If a code is needed, the api client asks for it and sends this same request again.
      const next = await api.request('releaseWaSettings', { params: { storeId: store.storeId } });
      setData(next);
      setNotice('Sesi WhatsApp lapak dilepas. Pesan ke pembeli kembali lewat WhatsApp BakulanKu.');
      setConfirmingRelease(false);
      setTest({ kind: 'idle' });
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
    setReleasing(false);
  }

  if (editing && canChange) {
    const close = () => { leftEditor.current = true; setEditing(false); };
    return (
      <Editor
        settings={data}
        onCancel={close}
        onSaved={(next) => {
          polling.current?.abort();
          setData(next);
          setTest({ kind: 'idle' });
          setNotice('Sesi disimpan. Uji kirim dulu supaya dipakai untuk pesan ke pembeli.');
          close();
        }}
      />
    );
  }

  const status = data.status;
  return (
    <div ref={top} tabIndex={-1} className="space-y-4 outline-none">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <div className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div className="flex items-center gap-2">
            <MessageSquare aria-hidden className="size-4 text-primary-strong" />
            <h3 className="text-base font-extrabold">Status Sesi WhatsApp</h3>
          </div>
          {data.configured && status ? (
            <Badge tone={status === 'terhubung' ? 'success' : status === 'gagal' ? 'warning' : 'neutral'}>
              {WA_STATUS_LABEL[status]}
            </Badge>
          ) : (
            <Badge tone="neutral">Bawaan BakulanKu</Badge>
          )}
        </div>

        {data.configured && status ? (
          <>
            <dl className="divide-y text-sm">
              <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0">
                <dt className="text-muted-foreground">Layanan</dt>
                <dd className="font-bold">{providerName(data.provider)}</dd>
              </div>
              {data.sessionId && (
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-muted-foreground">{data.provider === 'watzap' ? 'Number Key' : 'ID sesi'}</dt>
                  <dd className="break-all text-right font-semibold tabular-nums">{data.sessionId}</dd>
                </div>
              )}
              {data.baseUrl && (
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-muted-foreground">Alamat server</dt>
                  <dd className="break-all text-right font-semibold">{hostOf(data.baseUrl)}</dd>
                </div>
              )}
              {data.timeoutMs !== null && (
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-muted-foreground">Batas waktu</dt>
                  <dd className="font-semibold tabular-nums">{Math.round(data.timeoutMs / 1000)} detik</dd>
                </div>
              )}
              {data.testedAt && (
                <div className="flex items-center justify-between gap-4 py-2.5 last:pb-0">
                  <dt className="text-muted-foreground">Terakhir diuji</dt>
                  <dd className="text-right font-semibold tabular-nums">{dateTime.format(new Date(data.testedAt))}</dd>
                </div>
              )}
            </dl>
            <p className="rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
              {WA_STATUS_EXPLANATION[status]}
            </p>
          </>
        ) : (
          <p className="rounded-xl bg-surface p-4 text-sm leading-relaxed text-muted-foreground">
            Pesan ke pembeli saat ini dikirim lewat WhatsApp BakulanKu. Anda dapat memasang sesi WhatsApp lapak sendiri melalui layanan <strong>Wazap</strong>, <strong>StarSender</strong>, <strong>Fonnte</strong>, atau <strong>WatZap</strong>.
          </p>
        )}

        {test.kind === 'running' && (
          <p role="status" className="rounded-xl border border-border bg-surface p-3.5 text-xs font-semibold text-foreground">
            Menguji… pesan uji dikirim ke nomor WhatsApp Anda sendiri.
          </p>
        )}
        {test.kind === 'done' && data.status === 'terhubung' && (
          <p role="status" className="rounded-xl bg-success-soft p-3.5 text-xs font-bold text-success-strong">
            Uji berhasil. Pesan uji masuk ke WhatsApp Anda.
          </p>
        )}
        {test.kind === 'done' && data.status === 'gagal' && (
          <FormError message={`Uji gagal. ${providerName(data.provider)} menolak sesi atau kunci ini. Periksa pengaturan dan kunci API di ${providerName(data.provider)}.`} />
        )}
        {test.kind === 'slow' && (
          <p role="status" className="rounded-xl border border-border bg-surface p-3.5 text-xs text-muted-foreground">
            Hasil uji belum masuk. Tunggu sebentar, lalu muat ulang halaman ini.
          </p>
        )}
        {test.kind === 'error' && <FormError message={test.message} />}
        <FormError message={actionError} />

        <div className="flex flex-col gap-2.5 border-t pt-3 sm:flex-row sm:flex-wrap">
          {data.configured && canTest && (
            <Button type="button" loading={test.kind === 'running'} onClick={runTest} className="gap-1.5">
              <Send aria-hidden className="size-4" />
              Uji kirim ke nomor saya
            </Button>
          )}
          {canChange && (
            <Button
              type="button"
              variant={data.configured ? 'outline' : 'default'}
              disabled={test.kind === 'running'}
              onClick={() => {
                setNotice('');
                setEditing(true);
              }}
              className="gap-1.5"
            >
              <Settings2 aria-hidden className="size-4" />
              {data.configured ? 'Ganti sesi' : 'Pasang WhatsApp lapak'}
            </Button>
          )}
          {data.configured && canChange && (
            <Button
              type="button"
              variant="ghost"
              disabled={test.kind === 'running'}
              onClick={() => {
                setNotice('');
                setConfirmingRelease(true);
              }}
              className="gap-1.5 text-destructive hover:bg-primary-soft/40 sm:ml-auto"
            >
              <Trash2 aria-hidden className="size-4" />
              Lepas sesi
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmingRelease}
        title="Lepas sesi WhatsApp lapak?"
        description="Pesan ke pembeli akan kembali dikirim lewat WhatsApp BakulanKu. Aksi ini meminta kode verifikasi WhatsApp."
        confirmLabel="Ya, lepas sesi"
        cancelLabel="Batal"
        tone="destructive"
        loading={releasing}
        onCancel={() => {
          setConfirmingRelease(false);
          setTimeout(() => top.current?.focus(), 0);
        }}
        onConfirm={release}
      />
    </div>
  );
}

export function WaSettingsSection() {
  const { store } = useMerchantStore();
  const settings = useLoad((signal) => api.request('getWaSettings', { params: { storeId: store.storeId }, signal }), store.storeId);
  if (settings.data) {
    return <Summary key={store.storeId} initial={settings.data} canTest={store.permissions.includes('toko.pengaturan')} canChange={store.permissions.includes('wa.ubah')} />;
  }
  if (settings.error) return <ErrorBlock error={settings.error} onRetry={settings.reload} retrying={settings.loading} />;
  return <StatusBlock kind="loading" title="Memuat WhatsApp lapak…" />;
}
