'use client';

import { waProviderDefinition, type WaProviderId } from '@bakulanku/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldShell, inputClass } from '@/components/ui/form-controls';
import { SelectField } from '@/components/ui/select-field';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import {
  emptyWaForm, testFinished, waBody, waFormOf, WA_PROVIDER_OPTIONS, WA_STATUS_EXPLANATION, WA_STATUS_LABEL, type WaForm, type WaSettings,
} from '@/lib/store/wa-settings';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const POLL_MS = 2_000;
const POLL_TRIES = 15;

const providerName = (id: WaProviderId | null) => waProviderDefinition(id ?? 'wazap').label;
/** The host of an address the store typed, for the summary: the path and the rest are not needed to see where messages go. */
const hostOf = (address: string) => { try { return new URL(address).host; } catch { return address; } };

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
    <form ref={formRef} onSubmit={save} noValidate className="flex flex-col gap-3 rounded-lg border bg-card p-3">
      <SelectField label="Layanan WhatsApp" value={form.provider} onChange={(event) => switchProvider(event.target.value)}>
        {WA_PROVIDER_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </SelectField>
      {needsSession && (
        <FieldShell label={`${sessionField!.label} ${definition.label}`} hint={form.provider === 'wazap' ? `Ada di dashboard ${definition.label}, di sesi WhatsApp lapak Anda.` : sessionField!.hint}>
          {({ id, describedBy }) => (
            <input id={id} type="text" aria-describedby={describedBy} autoComplete="off" autoCapitalize="off" spellCheck={false}
              value={form.sessionId} onChange={(event) => change({ sessionId: event.target.value })} className={inputClass} />
          )}
        </FieldShell>
      )}
      <FieldShell label={`${definition.secretLabel} ${definition.label}`}
        hint={settings.configured ? `Ketik ulang kunci API. Kunci lama tidak bisa ditampilkan lagi. ${definition.secretHint}` : `${definition.secretHint} Kunci disimpan terenkripsi dan tidak bisa dilihat lagi, termasuk oleh Anda.`}>
        {({ id, describedBy }) => (
          <input id={id} type="password" aria-describedby={describedBy} autoComplete="off" autoCapitalize="off" spellCheck={false}
            value={form.apiKey} onChange={(event) => change({ apiKey: event.target.value })} className={inputClass} />
        )}
      </FieldShell>
      {addressField && (
        <FieldShell label="Alamat API (boleh dikosongkan)"
          hint={form.provider === 'wazap' ? 'Kosongkan untuk memakai server Wazap bawaan BakulanKu. Kalau diisi: diawali https:// dan berupa nama situs.' : `Diawali https://. ${addressField.hint}`}>
          {({ id, describedBy }) => (
            <input id={id} type="url" inputMode="url" aria-describedby={describedBy} autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={190}
              placeholder={addressField.placeholder} value={form.baseUrl} onChange={(event) => change({ baseUrl: event.target.value })} className={inputClass} />
          )}
        </FieldShell>
      )}
      <FieldShell label="Batas waktu menunggu, dalam detik (boleh dikosongkan)" hint="Berapa lama menunggu jawaban sebelum dianggap gagal. Kosong berarti 15 detik.">
        {({ id, describedBy }) => (
          <input id={id} type="text" inputMode="numeric" aria-describedby={describedBy} autoComplete="off"
            value={form.seconds} onChange={(event) => change({ seconds: event.target.value })} className={inputClass} />
        )}
      </FieldShell>
      <p className="text-sm text-muted-foreground">
        Menyimpan meminta kode WhatsApp. Setelah disimpan, sesi harus diuji dulu sebelum dipakai mengirim pesan.
      </p>
      <FormError message={error} />
      <div className="flex gap-3">
        <Button type="button" variant="outline" size="lg" className="flex-1" onClick={onCancel}>Batal</Button>
        <Button type="submit" size="lg" className="flex-1" loading={sending}>Simpan sesi</Button>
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
  const confirmRef = useRef<HTMLDivElement>(null);
  // One controller for every look at the result: leaving the screen, replacing or releasing the session stops the polling.
  const polling = useRef<AbortController | null>(null);
  useEffect(() => () => polling.current?.abort(), []);
  useEffect(() => { if (confirmingRelease) confirmRef.current?.focus(); }, [confirmingRelease]);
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
      setNotice('Sesi WhatsApp lapak dilepas. Pesan ke pembeli lewat WhatsApp BakulanKu.');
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
      <Editor settings={data} onCancel={close}
        onSaved={(next) => { polling.current?.abort(); setData(next); setTest({ kind: 'idle' }); setNotice('Sesi disimpan. Uji kirim dulu supaya dipakai untuk pesan ke pembeli.'); close(); }} />
    );
  }

  const status = data.status;
  return (
    <div ref={top} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      {data.configured && status ? (
        <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1">
            <dt className="text-sm font-semibold text-muted-foreground">Layanan</dt><dd className="font-semibold">{providerName(data.provider)}</dd>
            {data.sessionId && (<><dt className="text-sm font-semibold text-muted-foreground">{data.provider === 'watzap' ? 'Number Key' : 'ID sesi'}</dt><dd className="break-all font-semibold">{data.sessionId}</dd></>)}
            {data.baseUrl && (<><dt className="text-sm font-semibold text-muted-foreground">Alamat</dt><dd className="break-all font-semibold">{hostOf(data.baseUrl)}</dd></>)}
            <dt className="text-sm font-semibold text-muted-foreground">Status</dt>
            <dd><Badge tone={status === 'terhubung' ? 'success' : status === 'gagal' ? 'warning' : 'neutral'}>{WA_STATUS_LABEL[status]}</Badge></dd>
            {data.testedAt && (<><dt className="text-sm font-semibold text-muted-foreground">Diuji</dt><dd className="font-semibold">{dateTime.format(new Date(data.testedAt))}</dd></>)}
          </dl>
          <p className="text-sm">{WA_STATUS_EXPLANATION[status]}</p>
        </div>
      ) : (
        <p className="rounded-lg border bg-card p-3">
          Pesan ke pembeli dikirim lewat WhatsApp BakulanKu. Anda bisa memakai sesi WhatsApp lapak sendiri lewat Wazap, StarSender, Fonnte, atau WatZap.
        </p>
      )}
      {notice && <p role="status" className="rounded-lg bg-success-soft p-3 font-semibold text-success-strong">{notice}</p>}
      {test.kind === 'running' && <p role="status" className="rounded-lg border bg-card p-3">Menguji… pesan uji dikirim ke nomor WhatsApp Anda sendiri.</p>}
      {test.kind === 'done' && data.status === 'terhubung' && (
        <p role="status" className="rounded-lg bg-success-soft p-3 font-semibold text-success-strong">Uji berhasil. Pesan uji masuk ke WhatsApp Anda.</p>
      )}
      {test.kind === 'done' && data.status === 'gagal' && <FormError message={`Uji gagal. ${providerName(data.provider)} menolak sesi atau kunci ini. Periksa pengaturan dan kunci API di ${providerName(data.provider)}.`} />}
      {test.kind === 'slow' && <p role="status" className="rounded-lg border bg-card p-3">Hasil uji belum masuk. Tunggu sebentar, lalu muat ulang halaman ini.</p>}
      {test.kind === 'error' && <FormError message={test.message} />}
      <FormError message={actionError} />
      {confirmingRelease ? (
        <div ref={confirmRef} tabIndex={-1} className="flex flex-col gap-3 rounded-lg border bg-card p-3 outline-none">
          <p className="font-semibold">Lepas sesi WhatsApp lapak?</p>
          <p className="text-sm text-muted-foreground">Pesan ke pembeli kembali lewat WhatsApp BakulanKu. Meminta kode WhatsApp.</p>
          <div className="flex gap-3">
            <Button type="button" variant="outline" size="lg" className="flex-1" onClick={() => { setConfirmingRelease(false); setTimeout(() => top.current?.focus(), 0); }}>Batal</Button>
            <Button type="button" variant="destructive" size="lg" className="flex-1" loading={releasing} onClick={release}>Lepas sesi</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {data.configured && canTest && (
            <Button type="button" size="lg" loading={test.kind === 'running'} onClick={runTest}>Uji kirim ke nomor saya</Button>
          )}
          {canChange && (
            <Button type="button" variant="outline" size="lg" disabled={test.kind === 'running'} onClick={() => { setNotice(''); setEditing(true); }}>
              {data.configured ? 'Ganti sesi' : 'Pasang WhatsApp lapak'}
            </Button>
          )}
          {data.configured && canChange && (
            <Button type="button" variant="ghost" size="lg" disabled={test.kind === 'running'} onClick={() => { setNotice(''); setConfirmingRelease(true); }}>Lepas sesi</Button>
          )}
        </div>
      )}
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
