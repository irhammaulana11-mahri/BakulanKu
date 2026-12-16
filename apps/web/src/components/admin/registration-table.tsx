import { Eye } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ResponseOf } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { GOODS_LABELS } from '@/lib/goods';
import { RegistrationWarnings } from './registration-warnings';

type Registration = ResponseOf<'listRegistrations'>['items'][number];
type Tone = 'warning' | 'neutral' | 'success' | 'outline';

interface Props {
  items: Registration[];
  statusLabels: Record<Registration['status'], string>;
  formatTime: (iso: string) => string;
  onSelect: (item: Registration) => void;
  header?: ReactNode;
  footer?: ReactNode;
}

const TONES: Record<Registration['status'], Tone> = {
  menunggu_verifikasi: 'warning', menunggu_otp: 'neutral', disetujui: 'success', ditolak: 'outline',
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'TK';
}

/** Full-width Volt-style registration queue table with integrated footer slot. */
export function RegistrationTable({ items, statusLabels, formatTime, onSelect, header, footer }: Props) {
  const head = 'px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground';
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
      {header}
      {items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
          <caption className="sr-only">Pendaftaran pedagang</caption>
          <thead className="border-b bg-surface">
            <tr>
              <th scope="col" className={head}>Toko</th>
              <th scope="col" className={head}>Pendaftar</th>
              <th scope="col" className={head}>Lokasi</th>
              <th scope="col" className={head}>Dagangan</th>
              <th scope="col" className={head}>Status</th>
              <th scope="col" className={head}>Daftar</th>
              <th scope="col" className={`${head} text-right`}>Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.map((item) => (
              <tr key={item.id} className="transition-colors hover:bg-surface/80">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3 font-bold">
                    <span
                      aria-hidden
                      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong"
                    >
                      {initials(item.storeName)}
                    </span>
                    <span>{item.storeName}</span>
                  </div>
                  <RegistrationWarnings warnings={item.warnings} className="mt-2" />
                </td>
                <td className="px-4 py-3 text-sm font-medium">{item.name}</td>
                <td className="px-4 py-3 text-sm text-muted-foreground">
                  {item.marketName}
                  {item.isNewMarket && <Badge tone="outline" className="ml-2">Lokasi baru</Badge>}
                  {item.stall && <span className="block text-xs">Patokan: {item.stall}</span>}
                </td>
                <td className="px-4 py-3 text-sm">{GOODS_LABELS[item.goodsCategory]}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <Badge tone={TONES[item.status]}>{statusLabels[item.status]}</Badge>
                </td>
                <td className="px-4 py-3 text-sm tabular-nums text-muted-foreground">{formatTime(item.createdAt)}</td>
                <td className="px-4 py-3 text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Periksa ${item.storeName}`}
                    title="Periksa"
                    onClick={() => onSelect(item)}
                    className="size-12 text-muted-foreground hover:bg-primary-soft hover:text-primary-strong"
                  >
                    <Eye aria-hidden className="size-4" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
      {footer}
    </div>
  );
}
