'use client';

import { CheckCircle2, Cloud, MessageCircle, Radio, Send } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { AdminStatCard } from '@/components/admin/stat-card';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription } from '@/components/ui/card';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import {
  emptyWaForm, testFinished, waBody, waFormOf, WA_STATUS_EXPLANATION, WA_STATUS_LABEL, type WaForm, type WaSettings,
} from '@/lib/store/wa-settings';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';

const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const POLL_MS = 2_000;
const POLL_TRIES = 15;

const DEFAULT_WAZAP_URL = 'https://api-wazap.bolinggo.org/api/v1';
const DEFAULT_TIMEOUT_SECONDS = '15';

type Test = { kind: 'idle' } | { kind: 'running' } | { kind: 'done' } | { kind: 'slow' } | { kind: 'error'; message: string };
type WaFieldErrors = Partial<Record<'sessionId' | 'apiKey', string>>;

function statusBadge(data: WaSettings) {
  if (!data.configured || !data.status) return <Badge tone="neutral">Belum diisi</Badge>;
  if (data.status === 'terhubung') return <Badge tone="success">{WA_STATUS_LABEL[data.status]}</Badge>;
  if (data.status === 'gagal') return <Badge tone="warning">{WA_STATUS_LABEL[data.status]}</Badge>;
  return <Badge tone="warning">{WA_STATUS_LABEL[data.status]}</Badge>;
}

function Summary({ initial, canTest, canChange }: { initial: WaSettings; canTest: boolean; canChange: boolean }) {
  const { store } = useMerchantStore();
  const [data, setData] = useState(initial);
  const [form, setForm] = useState<WaForm>(() => (initial.configured ? waFormOf(initial) : emptyWaForm));
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<WaFieldErrors>({});
  const [formError, setFormError] = useState('');
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [notice, setNotice] = useState('');
  const [test, setTest] = useState<Test>({ kind: 'idle' });
  const [actionError, setActionError] = useState('');
  const polling = useRef<AbortController | null>(null);
  useEffect(() => () => polling.current?.abort(), []);

  const change = (values: Partial<WaForm>) => {
    setForm((now) => ({ ...now, ...values }));
    setFieldErrors((prev) => ({
      ...prev,
      ...(values.sessionId !== undefined ? { sessionId: undefined } : {}),
      ...(values.apiKey !== undefined ? { apiKey: undefined } : {}),
    }));
    setFormError('');
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    const sessionId = form.sessionId.trim();
    const apiKey = form.apiKey.trim();
    const nextErrors: WaFieldErrors = {};
    if (!sessionId) nextErrors.sessionId = 'Isi ID sesi';
    else if (!/^[A-Za-z0-9_-]+$/.test(sessionId)) nextErrors.sessionId = 'Hanya huruf, angka, garis bawah, atau tanda hubung';
    else if (sessionId.length > 64) nextErrors.sessionId = 'Maksimal 64 karakter';

    if (!apiKey) nextErrors.apiKey = 'Isi kunci API';
    else if (/\s/.test(apiKey)) nextErrors.apiKey = 'Kunci API tidak boleh ada spasi';
    else if (apiKey.length < 8) nextErrors.apiKey = 'Kunci API terlalu pendek';
    else if (apiKey.length > 256) nextErrors.apiKey = 'Maksimal 256 karakter';

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    const result = waBody(form);
    if ('error' in result) return setFormError(result.error);
    setSaving(true);
    setFieldErrors({});
    setFormError('');
    setNotice('');
    try {
      const next = await api.request('changeWaSettings', { params: { storeId: store.storeId }, body: result.body });
      polling.current?.abort();
      setData(next);
      setForm(next.configured ? waFormOf(next) : emptyWaForm);
      setTest({ kind: 'idle' });
      setNotice('Sesi disimpan. Uji kirim dulu supaya dipakai untuk pesan ke pembeli.');
    } catch (failure) {
      setFormError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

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
      const next = await api.request('releaseWaSettings', { params: { storeId: store.storeId } });
      setData(next);
      setForm(emptyWaForm);
      setNotice('Sesi WhatsApp lapak dilepas. Pesan ke pembeli lewat WhatsApp BakulanKu.');
      setConfirmRelease(false);
      setTest({ kind: 'idle' });
    } catch (failure) {
      setActionError(errorMessage(failure));
      setConfirmRelease(false);
    } finally {
      setReleasing(false);
    }
  }

  const usingStoreSession = Boolean(data.configured && data.status === 'terhubung');
  const testedLabel = data.testedAt ? dateTime.format(new Date(data.testedAt)) : 'Belum pernah';
  const statusText = data.configured && data.status ? WA_STATUS_LABEL[data.status] : 'Bawaan server';

  return (
    <div className="space-y-6">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />
      {test.kind === 'running' && <NoticeBadge tone="info" message="Menguji… pesan uji dikirim ke nomor WhatsApp Anda sendiri." />}
      {test.kind === 'done' && data.status === 'terhubung' && (
        <NoticeBadge message="Uji berhasil. Pesan uji masuk ke WhatsApp Anda." />
      )}
      {test.kind === 'slow' && <NoticeBadge tone="info" message="Hasil uji belum masuk. Tunggu sebentar, lalu muat ulang halaman ini." />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard
          icon={MessageCircle}
          label="Pengirim aktif"
          value={usingStoreSession ? 'WhatsApp Lapak' : 'WhatsApp BakulanKu'}
          hint={usingStoreSession ? `Sesi ${data.sessionId}` : 'Jalur bawaan platform'}
          tone={usingStoreSession ? 'success' : 'primary'}
        />
        <AdminStatCard
          icon={Radio}
          label="Status sesi lapak"
          value={statusText}
          hint={data.configured ? 'Terdaftar di WAZAP' : 'Opsional per lapak'}
          tone={data.status === 'terhubung' ? 'success' : data.status === 'gagal' ? 'warning' : 'neutral'}
        />
        <AdminStatCard
          icon={CheckCircle2}
          label="Uji kirim terakhir"
          value={testedLabel}
          hint="Kirim ke nomor Anda sendiri"
          tone={data.testedAt ? 'success' : 'neutral'}
        />
      </div>

      <Card className="flex flex-col gap-1 rounded-2xl p-5 shadow-card" role="status">
        <p className="font-bold">
          {usingStoreSession ? `Sekarang memakai: WhatsApp Lapak (${data.sessionId})` : 'Sekarang memakai: WhatsApp BakulanKu'}
        </p>
        <p className="text-sm text-muted-foreground">
          {data.configured && data.status
            ? WA_STATUS_EXPLANATION[data.status]
            : 'Pesan ke pembeli dikirim lewat WhatsApp BakulanKu. Anda dapat menghubungkan nomor WhatsApp lapak sendiri lewat WAZAP.'}
        </p>
      </Card>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left: Dynamic WAZAP Store Session Configuration */}
        <Card className="flex flex-col gap-4 rounded-2xl p-5 shadow-card lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3.5">
            <div className="flex items-start gap-3">
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
              >
                <MessageCircle className="size-5" />
              </span>
              <div>
                <h3 className="text-base font-extrabold">WhatsApp Lapak (WAZAP)</h3>
                <CardDescription>
                  Pakai nomor WhatsApp lapak Anda sendiri untuk mengirim kabar pesanan dan pengingat bon.
                </CardDescription>
              </div>
            </div>
            {statusBadge(data)}
          </div>

          {canChange ? (
            <form onSubmit={save} noValidate className="flex flex-col gap-4">
              <TextField
                subtle
                label="Alamat API"
                hint="Alamat server WAZAP dikelola oleh admin platform."
                inputMode="url"
                readOnly
                disabled
                value={DEFAULT_WAZAP_URL}
              />
              <TextField
                subtle
                label="ID sesi"
                hint="Sesi WhatsApp yang sudah tersambung di WAZAP. Huruf, angka, garis bawah, atau tanda hubung."
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={64}
                disabled={saving || test.kind === 'running'}
                value={form.sessionId}
                error={fieldErrors.sessionId}
                onChange={(event) => change({ sessionId: event.target.value })}
              />
              <TextField
                subtle
                label="Kunci API"
                type="password"
                autoComplete="new-password"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={256}
                hint={data.configured
                  ? 'Sudah tersimpan dan tidak bisa ditampilkan lagi. Ketik ulang kunci API saat menyimpan perubahan. Perlu izin pesan keluar (messages:send).'
                  : 'Dari akun WAZAP Anda, dengan izin pesan keluar (messages:send). Disimpan terenkripsi dan tidak bisa dibaca lagi.'}
                disabled={saving || test.kind === 'running'}
                value={form.apiKey}
                error={fieldErrors.apiKey}
                onChange={(event) => change({ apiKey: event.target.value })}
              />
              <TextField
                subtle
                label="Batas waktu menunggu (detik)"
                type="number"
                inputMode="numeric"
                hint="Batas waktu bawaan platform (15 detik) sebelum pengiriman dianggap gagal."
                readOnly
                disabled
                value={DEFAULT_TIMEOUT_SECONDS}
              />
              <p className="text-xs text-muted-foreground">
                Mengubah ID sesi atau kunci meminta verifikasi kode WhatsApp dan menonaktifkan sesi sampai lolos uji kirim lagi.
              </p>
              <FormError message={formError} />

              <div className="flex flex-wrap items-center gap-2.5 border-t pt-3">
                <Button type="submit" loading={saving} disabled={test.kind === 'running'}>
                  {data.configured ? 'Simpan perubahan sesi' : 'Simpan sesi'}
                </Button>
                {data.configured && canTest && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="gap-2 border border-border bg-card text-foreground hover:bg-surface"
                    loading={test.kind === 'running'}
                    disabled={saving}
                    onClick={runTest}
                  >
                    <Send aria-hidden className="size-4" />
                    Uji kirim ke nomor saya
                  </Button>
                )}
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              {data.configured ? (
                <dl className="divide-y rounded-xl border bg-surface/50 px-4">
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-sm text-muted-foreground">ID sesi</dt>
                    <dd className="break-all font-bold">{data.sessionId}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-sm text-muted-foreground">Status</dt>
                    <dd>{statusBadge(data)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">Pengaturan sesi hanya dapat diubah oleh pemilik lapak.</p>
              )}
              {data.configured && canTest && (
                <Button
                  type="button"
                  variant="ghost"
                  className="gap-2 border border-border bg-card text-foreground hover:bg-surface"
                  loading={test.kind === 'running'}
                  onClick={runTest}
                >
                  <Send aria-hidden className="size-4" />
                  Uji kirim ke nomor saya
                </Button>
              )}
            </div>
          )}

          {test.kind === 'done' && data.status === 'gagal' && (
            <FormError message="Uji gagal. WAZAP menolak sesi atau kunci ini. Periksa ID sesi dan kunci API di WAZAP." />
          )}
          {test.kind === 'error' && <FormError message={test.message} />}
          <FormError message={actionError} />
        </Card>

        {/* Right: Default & Alternative Gateways */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          <Card className="flex flex-col gap-3 rounded-2xl p-5 shadow-card">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold">WhatsApp BakulanKu (Bawaan)</h3>
                <CardDescription>
                  Jalur bawaan platform yang selalu siap mengirim notifikasi pesanan dan OTP.
                </CardDescription>
              </div>
              <Badge tone={!usingStoreSession ? 'success' : 'outline'}>
                {!usingStoreSession ? 'Dipakai sekarang' : 'Cadangan otomatis'}
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {usingStoreSession
                ? 'Jika sesi WAZAP lapak dilepas atau gagal mengirim, sistem otomatis kembali ke WhatsApp BakulanKu.'
                : 'Saat ini seluruh pesan pembeli dikirim lewat nomor resmi WhatsApp BakulanKu.'}
            </p>
            {data.configured && canChange && (
              <div className="border-t pt-3">
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full border border-border bg-card text-foreground hover:bg-surface"
                  disabled={test.kind === 'running' || releasing}
                  onClick={() => { setNotice(''); setConfirmRelease(true); }}
                >
                  Lepas sesi &amp; pakai WhatsApp BakulanKu
                </Button>
              </div>
            )}
          </Card>

          <Card className="flex flex-col gap-2 rounded-2xl border-dashed bg-card/80 p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud aria-hidden className="size-4 text-muted-foreground" />
                <h3 className="text-sm font-extrabold">WhatsApp Cloud API (Resmi)</h3>
              </div>
              <Badge tone="outline">Dalam pengembangan</Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Jalur resmi dari Meta untuk pengiriman pesan bisnis langsung. Belum tersedia untuk diaktifkan.
            </p>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmRelease}
        title="Lepas sesi WhatsApp lapak?"
        description="Pesan ke pembeli akan kembali dikirim melalui WhatsApp BakulanKu. Aksi ini meminta konfirmasi kode WhatsApp."
        confirmLabel="Ya, lepas sesi"
        cancelLabel="Batal"
        tone="destructive"
        loading={releasing}
        onCancel={() => setConfirmRelease(false)}
        onConfirm={() => void release()}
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
