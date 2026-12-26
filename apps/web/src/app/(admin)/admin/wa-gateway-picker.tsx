'use client';

import { ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { type Gateway, aboutOf, gatewayIcon, statusBadge } from './wa-gateways-shared';

export function WaGatewayPicker({ gateways, selectedId, onSelect }: {
  gateways: Gateway[];
  selectedId: Gateway['id'] | undefined;
  onSelect: (id: Gateway['id']) => void;
}) {
  return (
  <Card className="rounded-2xl p-4 shadow-card">
    <div className="mb-3 px-1">
      <h2 className="text-sm font-bold text-foreground">Jalur Pengiriman</h2>
      <p className="text-xs text-muted-foreground">Pilih penyedia untuk mengatur kredensial atau mengaktifkan jalur.</p>
    </div>
    <div className="flex flex-col gap-2" role="listbox" aria-label="Daftar jalur WhatsApp Gateway">
      {gateways.map((gateway) => {
        const about = aboutOf(gateway.id);
        const Icon = gatewayIcon(gateway.id);
        const selected = selectedId === gateway.id;
        return (
          <button
            key={gateway.id}
            type="button"
            role="option"
            aria-selected={selected}
            onClick={() => onSelect(gateway.id)}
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
  );
}
