'use client';

import { Globe, Landmark, MessageCircle, Tag, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { PlanPricesSettings, PlatformAccountSettings } from './billing-settings';
import { isAccessLost } from './access';
import { WaGateways } from './wa-gateways';
import { ProfileForm } from './settings-profile-form';
import { useLoad } from '@/lib/use-load';
import { cn } from '@/lib/utils';

type SettingsTab = 'profil' | 'paket' | 'rekening' | 'whatsapp';

const SETTINGS_TABS: { id: SettingsTab; label: string; icon: LucideIcon }[] = [
  { id: 'profil', label: 'Profil & Footer', icon: Globe },
  { id: 'paket', label: 'Harga Paket', icon: Tag },
  { id: 'rekening', label: 'Rekening Penerima', icon: Landmark },
  { id: 'whatsapp', label: 'WhatsApp Gateway', icon: MessageCircle },
];

function SettingsTabs({ value, onChange }: { value: SettingsTab; onChange: (next: SettingsTab) => void }) {
  return (
    <div
      role="tablist"
      aria-label="Bagian pengaturan platform"
      className="flex w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1"
    >
      {SETTINGS_TABS.map(({ id, label, icon: Icon }) => {
        const active = id === value;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={cn(
              'inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:flex-initial sm:text-sm',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              active
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-surface hover:text-foreground',
            )}
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SettingsForm({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const [tab, setTab] = useState<SettingsTab>('profil');
  const { data, error, loading, reload } = useLoad(() => api.request('getPlatformSettings'), 'platform-settings');
  const accessLost = isAccessLost(error);
  useEffect(() => { if (accessLost) onAccessLost(error); }, [accessLost, error, onAccessLost]);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param === 'profil' || param === 'paket' || param === 'rekening' || param === 'whatsapp') {
      setTab(param);
    }
  }, []);

  if (tab === 'whatsapp') {
    return (
      <div className="space-y-6">
        <SettingsTabs value={tab} onChange={setTab} />
        <WaGateways onAccessLost={onAccessLost} />
      </div>
    );
  }

  if (data) {
    return (
      <div className="space-y-6">
        <SettingsTabs value={tab} onChange={setTab} />

        {tab === 'profil' && (
          <div className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
            <ProfileForm initial={data} onAccessLost={onAccessLost} />
          </div>
        )}
        {tab === 'paket' && (
          <div className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
            <PlanPricesSettings onAccessLost={onAccessLost} />
          </div>
        )}
        {tab === 'rekening' && (
          <div className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
            <PlatformAccountSettings onAccessLost={onAccessLost} />
          </div>
        )}
      </div>
    );
  }
  if (error && !accessLost) return <ErrorBlock error={error} onRetry={reload} retrying={loading} />;
  return <StatusBlock kind="loading" title="Memuat pengaturan…" />;
}
