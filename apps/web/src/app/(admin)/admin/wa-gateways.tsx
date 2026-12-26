'use client';

import { CheckCircle2, MessageCircle, Radio, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { ErrorBlock } from '@/components/error-block';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { type Gateway, aboutOf } from './wa-gateways-shared';
import { WaGatewayPicker } from './wa-gateway-picker';
import { GatewayDetailPanel } from './wa-gateway-detail';
import { isAccessLost } from './access';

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
          <WaGatewayPicker gateways={data.gateways} selectedId={selectedGateway?.id} onSelect={setSelectedId} />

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
