'use client';

import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { Card, CardDescription } from '@/components/ui/card';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { type List, type Gateway, isKeyed, aboutOf, gatewayIcon, statusBadge } from './wa-gateways-shared';
import { KeyedForm } from './wa-gateway-form';
import { isAccessLost } from './access';

const POLL_EVERY_MS = 2000;
const POLL_TIMES = 15;


const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
});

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

export function GatewayDetailPanel({ gateway, onList, reload, onAccessLost }: {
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
