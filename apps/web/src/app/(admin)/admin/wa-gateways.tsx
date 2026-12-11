'use client';

import { apiSchema, WA_PROVIDER_IDS, waProviderDefinition, type WaProviderId } from '@bakulanku/shared';
import { CheckCircle2, MessageCircle, Radio } from 'lucide-react';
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

function statusBadge(gateway: Gateway) {
  if (!gateway.available) return <Badge tone="outline">{gateway.devOnly ? 'Tidak untuk produksi' : 'Belum tersedia'}</Badge>;
  if (gateway.active) return <Badge tone="success">Dipakai sekarang</Badge>;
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
  useEffect(() => { if (accessLost) onAccessLost(error); }, [accessLost, error, onAccessLost]);

  if (!data) {
    if (error && !accessLost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
    return <StatusBlock kind="loading" title="Memuat pengaturan WhatsApp…" />;
  }
  const active = data.gateways.find((gateway) => gateway.active);
  const availableCount = data.gateways.filter((g) => g.available).length;
  const testedOkCount = data.gateways.filter((g) => g.status === 'terhubung').length;

  const keyedGateways = data.gateways.filter((g) => isKeyed(g.id));
  const otherGateways = data.gateways.filter((g) => !isKeyed(g.id));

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

      <Card className="flex flex-col gap-1 rounded-2xl p-5 shadow-card" role="status">
        <p className="font-bold">{active ? `Sekarang memakai: ${aboutOf(active.id).name}` : 'Sekarang memakai pengaturan bawaan server'}</p>
        <p className="text-sm text-muted-foreground">
          {active
            ? 'Kalau gateway ini gagal diuji lagi atau pengaturannya diubah, otomatis kembali ke pengaturan bawaan server supaya kode masuk tetap terkirim.'
            : 'Pengaturan bawaan server dipasang oleh pengelola server, dan tetap menjadi cadangan.'}
        </p>
      </Card>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-7">
          {keyedGateways.map((gateway) => (
            <GatewayCard key={gateway.id} gateway={gateway} onList={setData} reload={reload} onAccessLost={onAccessLost} />
          ))}
        </div>
        <div className="flex flex-col gap-5 lg:col-span-5">
          {otherGateways.map((gateway) => (
            <GatewayCard key={gateway.id} gateway={gateway} onList={setData} reload={reload} onAccessLost={onAccessLost} />
          ))}
        </div>
      </div>
    </div>
  );
}

function GatewayCard({ gateway, onList, reload, onAccessLost }: {
  gateway: Gateway; onList: (list: List) => void; reload: () => void; onAccessLost: (error: unknown) => void;
}) {
  const about = aboutOf(gateway.id);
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
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold leading-snug">{about.name}</h2>
        {statusBadge(gateway)}
      </div>
      <CardDescription>{about.text}</CardDescription>

      {isKeyed(gateway.id) && <KeyedForm gateway={gateway} provider={gateway.id} busy={busy} setBusy={guarded} onList={onList} />}

      {gateway.available && !isKeyed(gateway.id) && !gateway.active && (
        <Button
          variant="ghost"
          className="border border-border bg-card text-foreground hover:bg-surface"
          loading={busy === 'switch'}
          onClick={() => setConfirmSwitch('activate')}
        >
          Pakai gateway ini
        </Button>
      )}

      {isKeyed(gateway.id) && gateway.configured && (
        <div className="flex flex-col gap-2 border-t pt-3">
          <p className="text-sm text-muted-foreground">
            Uji mengirim satu pesan ke nomor WhatsApp Anda sendiri dengan pengaturan yang tersimpan di atas.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="ghost"
              className="border border-border bg-card text-foreground hover:bg-surface"
              loading={busy === 'test'}
              disabled={busy !== undefined && busy !== 'test'}
              onClick={test}
            >
              Uji kirim ke nomor saya
            </Button>
            {!gateway.active && (
              <Button
                loading={busy === 'switch'}
                disabled={gateway.status !== 'terhubung' || (busy !== undefined && busy !== 'switch')}
                onClick={() => setConfirmSwitch('activate')}
              >
                Pakai gateway ini
              </Button>
            )}
          </div>
          {!gateway.active && gateway.status !== 'terhubung' && (
            <p className="text-sm text-muted-foreground">Tombol “Pakai gateway ini” aktif setelah gateway lolos uji.</p>
          )}
        </div>
      )}

      {gateway.active && (
        <Button
          variant="ghost"
          className="border border-border bg-card text-foreground hover:bg-surface"
          loading={busy === 'switch'}
          onClick={() => setConfirmSwitch('deactivate')}
        >
          Kembali ke pengaturan bawaan server
        </Button>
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
          hint={`Diawali https://, tanpa kata sandi di dalamnya. ${addressField.hint}`}
          inputMode="url" autoComplete="off" maxLength={190} placeholder={addressField.placeholder}
          value={baseUrl} error={errors.baseUrl} disabled={saving}
          onChange={(event) => edited(setBaseUrl)(event.target.value)}
        />
      )}
      {needsSession && (
        <TextField
          subtle
          label={sessionField!.label}
          hint={provider === 'wazap' ? 'Sesi WhatsApp yang sudah tersambung di Wazap. Huruf, angka, garis bawah, atau tanda hubung.' : sessionField!.hint}
          autoComplete="off" maxLength={64}
          value={sessionId} error={errors.sessionId} disabled={saving}
          onChange={(event) => edited(setSessionId)(event.target.value)}
        />
      )}
      <TextField
        subtle
        label={definition.secretLabel}
        type="password" autoComplete="new-password" maxLength={256}
        hint={gateway.keySet
          ? `Sudah tersimpan dan tidak bisa ditampilkan lagi. Kosongkan kalau tidak ingin menggantinya. ${definition.secretHint}`
          : `${definition.secretHint} Disimpan tersegel dan tidak bisa dibaca lagi.`}
        value={apiKey} error={errors.apiKey} disabled={saving}
        onChange={(event) => edited(setApiKey)(event.target.value)}
      />
      <TextField
        subtle
        label="Batas waktu menunggu (detik)"
        type="number" inputMode="numeric" min={1} max={60}
        hint="Berapa lama menunggu jawaban gateway sebelum dianggap gagal. Bawaan 15."
        value={seconds} error={errors.timeoutMs} disabled={saving}
        onChange={(event) => edited(setSeconds)(event.target.value)}
      />
      <p className="text-sm text-muted-foreground">
        Mengubah alamat, ID sesi atau Number Key, batas waktu, atau kunci mematikan gateway ini sampai diuji lagi.
      </p>
      <Button type="submit" loading={saving} disabled={busy !== undefined && !saving}>Simpan</Button>
      <p role="status" className="font-semibold">{saved && 'Tersimpan. Uji dulu sebelum dipakai.'}</p>
    </form>
  );
}
