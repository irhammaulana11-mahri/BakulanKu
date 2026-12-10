'use client';

import { apiSchema } from '@bakulanku/shared';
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

const DEFAULT_ADDRESS = 'https://api-wazap.bolinggo.org/api/v1';
const POLL_EVERY_MS = 2000;
const POLL_TIMES = 15;

const ABOUT: Record<Gateway['id'], { name: string; text: string }> = {
  wazap: { name: 'Wazap', text: 'Gateway di wazap.bolinggo.org. Isi alamat API, ID sesi, dan kunci API dari akun Wazap Anda.' },
  cloud_api: { name: 'WhatsApp Cloud API (resmi)', text: 'Jalur resmi dari Meta. Belum dibangun, jadi belum bisa dipilih.' },
  outbox: { name: 'Berkas uji (outbox)', text: 'Pesan hanya ditulis ke berkas di server dan tidak terkirim ke siapa pun. Untuk pengembangan, bukan untuk server produksi.' },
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

  const primaryGateway = data.gateways.find((g) => g.id === 'wazap');
  const secondaryGateways = data.gateways.filter((g) => g.id !== 'wazap');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard
          icon={MessageCircle}
          label="Gateway aktif"
          value={active ? ABOUT[active.id].name : 'Bawaan server'}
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
        <p className="font-bold">{active ? `Sekarang memakai: ${ABOUT[active.id].name}` : 'Sekarang memakai pengaturan bawaan server'}</p>
        <p className="text-sm text-muted-foreground">
          {active
            ? 'Kalau gateway ini gagal diuji lagi atau pengaturannya diubah, otomatis kembali ke pengaturan bawaan server supaya kode masuk tetap terkirim.'
            : 'Pengaturan bawaan server dipasang oleh pengelola server, dan tetap menjadi cadangan.'}
        </p>
      </Card>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {primaryGateway && (
          <div className="lg:col-span-7">
            <GatewayCard gateway={primaryGateway} onList={setData} reload={reload} onAccessLost={onAccessLost} />
          </div>
        )}
        <div className="flex flex-col gap-5 lg:col-span-5">
          {secondaryGateways.map((gateway) => (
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
  const about = ABOUT[gateway.id];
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
            : 'Gagal diuji. Periksa alamat, ID sesi, dan kunci API, lalu simpan dan uji lagi.');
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

      {gateway.id === 'wazap' && <WazapForm gateway={gateway} busy={busy} setBusy={guarded} onList={onList} />}

      {gateway.available && gateway.id !== 'wazap' && !gateway.active && (
        <Button
          variant="ghost"
          className="border border-border bg-card text-foreground hover:bg-surface"
          loading={busy === 'switch'}
          onClick={() => setConfirmSwitch('activate')}
        >
          Pakai gateway ini
        </Button>
      )}

      {gateway.id === 'wazap' && gateway.configured && (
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

function WazapForm({ gateway, busy, setBusy, onList }: {
  gateway: Gateway; busy: 'save' | 'test' | 'switch' | undefined;
  setBusy: (kind: 'save', work: () => Promise<void>) => Promise<void>; onList: (list: List) => void;
}) {
  const [baseUrl, setBaseUrl] = useState(gateway.baseUrl ?? DEFAULT_ADDRESS);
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
    const parsed = apiSchema.waGatewayBody.safeParse({
      baseUrl: baseUrl.trim(), sessionId: sessionId.trim(), timeoutMs: Number.isFinite(timeoutMs) ? timeoutMs : 0,
      ...(apiKey.trim() && { apiKey: apiKey.trim() }),
    });
    const next: FieldErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof FieldErrors;
        next[field] ??= field === 'timeoutMs' ? 'Batas waktu 1 sampai 60 detik' : issue.message;
      }
    }
    if (!gateway.keySet && !apiKey.trim()) next.apiKey ??= 'Isi kunci API untuk pengaturan pertama';
    setErrors(next);
    if (!parsed.success || Object.keys(next).length > 0) return;
    void setBusy('save', async () => {
      onList(await api.request('saveWaGateway', { params: { gatewayId: 'wazap' }, body: parsed.data }));
      setApiKey('');
      setSaved(true);
    });
  }

  const saving = busy === 'save';
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <TextField
        subtle
        label="Alamat API"
        hint="Diawali https://, tanpa kata sandi di dalamnya. Contoh: https://api-wazap.bolinggo.org/api/v1"
        inputMode="url" autoComplete="off" maxLength={190}
        value={baseUrl} error={errors.baseUrl} disabled={saving}
        onChange={(event) => edited(setBaseUrl)(event.target.value)}
      />
      <TextField
        subtle
        label="ID sesi"
        hint="Sesi WhatsApp yang sudah tersambung di Wazap. Huruf, angka, garis bawah, atau tanda hubung."
        autoComplete="off" maxLength={64}
        value={sessionId} error={errors.sessionId} disabled={saving}
        onChange={(event) => edited(setSessionId)(event.target.value)}
      />
      <TextField
        subtle
        label="Kunci API"
        type="password" autoComplete="new-password" maxLength={256}
        hint={gateway.keySet
          ? 'Sudah tersimpan dan tidak bisa ditampilkan lagi. Kosongkan kalau tidak ingin menggantinya. Perlu izin pesan keluar (messages:send).'
          : 'Dari akun Wazap Anda, dengan izin pesan keluar (messages:send). Disimpan tersegel dan tidak bisa dibaca lagi.'}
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
        Mengubah alamat, ID sesi, batas waktu, atau kunci mematikan gateway ini sampai diuji lagi.
      </p>
      <Button type="submit" loading={saving} disabled={busy !== undefined && !saving}>Simpan</Button>
      <p role="status" className="font-semibold">{saved && 'Tersimpan. Uji dulu sebelum dipakai.'}</p>
    </form>
  );
}
