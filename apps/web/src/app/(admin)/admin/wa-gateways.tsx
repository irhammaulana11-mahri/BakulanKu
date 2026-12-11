'use client';

import { apiSchema, WA_PROVIDER_IDS, waProviderDefinition, type WaProviderId } from '@bakulanku/shared';
import { CheckCircle2, ChevronRight, Cloud, FlaskConical, MessageCircle, Radio, Send, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { AdminStatCard } from '@/components/admin/stat-card';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription } from '@/components/ui/card';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';
import { isAccessLost } from './access';

type List = ResponseOf<'getWaGateways'>;
type Gateway = List['gateways'][number];

const POLL_EVERY_MS = 2000;
const POLL_TIMES = 15;

/** The gateways that are set up with an address and a key; their texts come from the shared definition. */
const isKeyed = (id: Gateway['id']): id is WaProviderId => (WA_PROVIDER_IDS as readonly string[]).includes(id);

const FIXED_ABOUT = {
  cloud_api: { name: 'WhatsApp Cloud API (resmi)', text: 'Jalur resmi dari Meta. Belum dibangun, jadi belum bisa dipilih.' },
  outbox: { name: 'Berkas uji (outbox)', text: 'Pesan hanya ditulis ke berkas di server dan tidak terkirim ke siapa pun. Untuk pengembangan, bukan untuk server produksi.' },
} as const;

const aboutOf = (id: Gateway['id']): { name: string; text: string } => {
  if (!isKeyed(id)) return FIXED_ABOUT[id];
  const definition = waProviderDefinition(id);
  return { name: definition.label, text: definition.description };
};

function gatewayIcon(id: Gateway['id']) {
  if (id === 'cloud_api') return Cloud;
  if (id === 'outbox') return FlaskConical;
  if (id === 'starsender') return Send;
  return MessageCircle;
}

function statusBadge(gateway: Gateway) {
  if (!gateway.available) return <Badge tone="outline">{gateway.devOnly ? 'Mode dev' : 'Segera hadir'}</Badge>;
  if (gateway.active) return <Badge tone="success">Dipakai</Badge>;
  if (!gateway.configured) return <Badge tone="neutral">Belum diisi</Badge>;
  if (gateway.status === 'terhubung') return <Badge tone="success">Lolos uji</Badge>;
  if (gateway.status === 'gagal') return <Badge tone="warning">Gagal diuji</Badge>;
  return <Badge tone="warning">Belum diuji</Badge>;
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
});

/** "Pengaturan WhatsApp": which gateway sends every WhatsApp message. The API key is sent once and never shown again. */
export function WaGateways({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const { data, error, loading, reload, setData } = useLoad(() => api.request('getWaGateways'), 'wa-gateways');
  const accessLost = isAccessLost(error);
  const [selectedId, setSelectedId] = useState<Gateway['id'] | null>(null);
  useEffect(() => { if (accessLost) onAccessLost(error); }, [accessLost, error, onAccessLost]);

  if (!data) {
    if (error && !accessLost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
    return <StatusBlock kind="loading" title="Memuat pengaturan WhatsApp…" />;
  }

  const active = data.gateways.find((gateway) => gateway.active);
  const availableCount = data.gateways.filter((g) => g.available).length;
  const testedOkCount = data.gateways.filter((g) => g.status === 'terhubung').length;

  const fallbackGateway = active ?? data.gateways.find((g) => g.available) ?? data.gateways[0];
  const selectedGateway = data.gateways.find((g) => g.id === selectedId) ?? fallbackGateway;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard
          icon={MessageCircle}
          label="Gateway aktif"
          value={active ? aboutOf(active.id).name : 'Bawaan server'}
          hint="Dipakai untuk OTP & kabar pesanan"
          tone={active ? 'success' : 'neutral'}
        />
        <AdminStatCard
          icon={Radio}
          label="Jalur tersedia"
          value={availableCount}
          hint={`Dari ${data.gateways.length} opsi gateway`}
          tone="primary"
        />
        <AdminStatCard
          icon={CheckCircle2}
          label="Lolos uji kirim"
          value={testedOkCount}
          hint="Siap diaktifkan"
          tone={testedOkCount > 0 ? 'success' : 'neutral'}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-4">
          <Card className="rounded-2xl p-4 shadow-card">
            <div className="mb-3 px-1">
              <h2 className="text-sm font-bold text-foreground">Jalur Pengiriman</h2>
              <p className="text-xs text-muted-foreground">Pilih penyedia untuk mengatur kredensial atau mengaktifkan jalur.</p>
            </div>
            <div className="flex flex-col gap-2" role="listbox" aria-label="Daftar jalur WhatsApp Gateway">
              {data.gateways.map((gateway) => {
                const about = aboutOf(gateway.id);
                const Icon = gatewayIcon(gateway.id);
                const selected = selectedGateway?.id === gateway.id;
                return (
                  <button
                    key={gateway.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => setSelectedId(gateway.id)}
                    className={cn(
                      'flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                      selected
                        ? 'border-primary bg-surface shadow-xs ring-1 ring-primary/20'
                        : 'border-border bg-card hover:bg-surface/70',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={cn(
                          'flex size-9 shrink-0 items-center justify-center rounded-lg border',
                          gateway.active
                            ? 'border-success/30 bg-success-soft text-success-strong'
                            : selected
                              ? 'border-primary/25 bg-accent text-primary-strong'
                              : 'border-border bg-surface text-muted-foreground',
                        )}
                      >
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-foreground">{about.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {gateway.active ? 'Aktif mengirim pesan' : gateway.available ? 'Dapat dikonfigurasi' : 'Belum tersedia'}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {statusBadge(gateway)}
                      <ChevronRight className={cn('size-4 text-muted-foreground transition-transform', selected && 'text-primary-strong')} aria-hidden="true" />
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface/70 p-4 text-xs leading-relaxed text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary-strong" aria-hidden="true" />
            <p role="status">
              {active
                ? 'Cadangan otomatis: bila gateway aktif gagal diuji ulang atau diubah pengaturannya, sistem otomatis kembali ke pengaturan bawaan server agar OTP tetap terkirim.'
                : 'Saat ini sistem memakai pengaturan bawaan server yang dipasang pengelola server sebagai jalur utama dan cadangan.'}
            </p>
          </div>
        </div>

        <div className="lg:col-span-8">
          {selectedGateway && (
            <GatewayDetailPanel
              key={selectedGateway.id}
              gateway={selectedGateway}
              onList={setData}
              reload={reload}
              onAccessLost={onAccessLost}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function StepPill({ step, label, done }: { step: number; label: string; done: boolean }) {
  return (
    <div
      className={cn(
        'flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-semibold',
        done ? 'border-success/30 bg-success-soft text-success-strong' : 'border-border bg-surface/60 text-muted-foreground',
      )}
    >
      <span
        className={cn(
          'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
          done ? 'bg-success text-success-foreground' : 'border border-border bg-card text-foreground',
        )}
      >
        {done ? '✓' : step}
      </span>
      <span className="truncate">{label}</span>
    </div>
  );
}

function GatewayDetailPanel({ gateway, onList, reload, onAccessLost }: {
  gateway: Gateway; onList: (list: List) => void; reload: () => void; onAccessLost: (error: unknown) => void;
}) {
  const about = aboutOf(gateway.id);
  const Icon = gatewayIcon(gateway.id);
  const [busy, setBusy] = useState<'save' | 'test' | 'switch'>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [confirmSwitch, setConfirmSwitch] = useState<'activate' | 'deactivate' | null>(null);
  const cancel = useRef<AbortController>(null);
  useEffect(() => () => cancel.current?.abort(), []);

  async function guarded(kind: 'save' | 'test' | 'switch', work: () => Promise<void>) {
    setBusy(kind);
    setError(undefined);
    setNotice(undefined);
    try {
      await work();
    } catch (failure) {
      if (isAccessLost(failure)) onAccessLost(failure);
      else setError(errorMessage(failure));
    } finally {
      setBusy(undefined);
    }
  }

  async function test() {
    await guarded('test', async () => {
      const before = gateway.testedAt;
      await api.request('testWaGateway', { params: { gatewayId: gateway.id } });
      setNotice('Pesan uji dikirim ke WhatsApp Anda sendiri. Menunggu hasilnya…');
      cancel.current?.abort();
      const controller = new AbortController();
      cancel.current = controller;
      for (let attempt = 0; attempt < POLL_TIMES; attempt++) {
        await wait(POLL_EVERY_MS, controller.signal);
        if (controller.signal.aborted) return;
        const list = await api.request('getWaGateways', { signal: controller.signal });
        const now = list.gateways.find((entry) => entry.id === gateway.id);
        if (now && now.testedAt && now.testedAt !== before) {
          onList(list);
          setNotice(now.status === 'terhubung'
            ? 'Lolos uji. Cek WhatsApp Anda: pesan uji sudah masuk. Gateway ini sekarang bisa dipakai.'
            : 'Gagal diuji. Periksa pengaturan dan kunci API, lalu simpan dan uji lagi.');
          return;
        }
      }
      setNotice('Hasil uji belum masuk. Tunggu sebentar lalu muat ulang halaman ini.');
      reload();
    });
  }

  const switchTo = (call: () => Promise<List>) => guarded('switch', async () => onList(await call()));

  return (
    <Card className="flex flex-col gap-5 rounded-2xl p-5 shadow-card sm:p-6">
      <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-primary-strong">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold leading-snug text-foreground">{about.name}</h2>
              {statusBadge(gateway)}
            </div>
            <CardDescription>{about.text}</CardDescription>
          </div>
        </div>
      </div>

      {isKeyed(gateway.id) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" aria-label="Tahapan aktivasi gateway">
          <StepPill step={1} label="Simpan pengaturan" done={gateway.configured} />
          <StepPill step={2} label="Uji kirim WA" done={gateway.status === 'terhubung'} />
          <StepPill step={3} label="Aktifkan gateway" done={gateway.active} />
        </div>
      )}

      {isKeyed(gateway.id) && (
        <KeyedForm gateway={gateway} provider={gateway.id} busy={busy} setBusy={guarded} onList={onList} />
      )}

      {!gateway.available && (
        <div className="rounded-xl border border-dashed border-border bg-surface/60 p-4 text-sm text-muted-foreground">
          Jalur ini belum tersedia untuk dipilih. Gunakan penyedia API yang aktif atau pengaturan bawaan server.
        </div>
      )}

      {isKeyed(gateway.id) && gateway.configured && (
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-bold text-foreground">Uji & Aktivasi Jalur</p>
            <p className="text-xs text-muted-foreground">
              Kirim satu pesan uji ke nomor WhatsApp Anda sendiri. {!gateway.active && gateway.status !== 'terhubung' && 'Tombol aktivasi terbuka setelah lolos uji.'}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row sm:items-center">
            <Button
              variant="outline"
              className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
              loading={busy === 'test'}
              disabled={busy !== undefined && busy !== 'test'}
              onClick={test}
            >
              Uji kirim ke nomor saya
            </Button>
            {!gateway.active ? (
              <Button
                className="w-full sm:w-auto"
                loading={busy === 'switch'}
                disabled={gateway.status !== 'terhubung' || (busy !== undefined && busy !== 'switch')}
                onClick={() => setConfirmSwitch('activate')}
              >
                Pakai gateway ini
              </Button>
            ) : (
              <Button
                variant="outline"
                className="w-full border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
                loading={busy === 'switch'}
                onClick={() => setConfirmSwitch('deactivate')}
              >
                Kembali ke bawaan server
              </Button>
            )}
          </div>
        </div>
      )}

      {gateway.available && !isKeyed(gateway.id) && (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            {gateway.active
              ? 'Jalur ini sedang aktif. Anda dapat mengembalikannya ke pengaturan bawaan server kapan saja.'
              : 'Aktifkan jalur ini bila ingin mengarahkan pengiriman pesan ke berkas uji.'}
          </p>
          {!gateway.active ? (
            <Button
              variant="outline"
              className="w-full shrink-0 border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
              loading={busy === 'switch'}
              onClick={() => setConfirmSwitch('activate')}
            >
              Pakai gateway ini
            </Button>
          ) : (
            <Button
              variant="outline"
              className="w-full shrink-0 border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
              loading={busy === 'switch'}
              onClick={() => setConfirmSwitch('deactivate')}
            >
              Kembali ke bawaan server
            </Button>
          )}
        </div>
      )}

      <FormError message={error} />
      {notice && <p role="status" className="rounded-xl bg-success-soft px-3.5 py-2.5 text-sm font-bold text-success-strong">{notice}</p>}

      <ConfirmDialog
        open={confirmSwitch !== null}
        title={confirmSwitch === 'activate' ? `Aktifkan ${about.name}?` : 'Kembali ke pengaturan bawaan server?'}
        description={
          confirmSwitch === 'activate'
            ? `Semua pesan WhatsApp BakulanKu (OTP, kabar pesanan, dan pengingat) akan dikirim melalui ${about.name}.`
            : `Gateway ${about.name} akan dinonaktifkan dan pengiriman pesan kembali memakai pengaturan bawaan server.`
        }
        confirmLabel={confirmSwitch === 'activate' ? 'Ya, aktifkan' : 'Ya, kembalikan'}
        cancelLabel="Batal"
        tone={confirmSwitch === 'deactivate' ? 'destructive' : 'default'}
        loading={busy === 'switch'}
        onCancel={() => setConfirmSwitch(null)}
        onConfirm={() => {
          const mode = confirmSwitch;
          setConfirmSwitch(null);
          if (mode === 'activate') {
            void switchTo(() => api.request('activateWaGateway', { params: { gatewayId: gateway.id } }));
          } else if (mode === 'deactivate') {
            void switchTo(() => api.request('deactivateWaGateways'));
          }
        }}
      />
    </Card>
  );
}

type FieldErrors = Partial<Record<'baseUrl' | 'sessionId' | 'apiKey' | 'timeoutMs', string>>;

/** The address Wazap is offered with. StarSender's own address is filled in by the server when the field is left empty. */
const WAZAP_ADDRESS = 'https://api-wazap.bolinggo.org/api/v1';

function KeyedForm({ gateway, provider, busy, setBusy, onList }: {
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
