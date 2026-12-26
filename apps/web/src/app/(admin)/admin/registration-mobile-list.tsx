import { ChevronRight } from 'lucide-react';
import { RegistrationWarnings } from '@/components/admin/registration-warnings';
import { Badge } from '@/components/ui/badge';
import { STATUS_LABELS, formatTime } from './labels';
import { type Registration } from './registration-queue-shared';

/** The queue as a list of buttons, for phones. */
export function RegistrationMobileList({ items, onSelect }: { items: Registration[]; onSelect: (item: Registration) => void }) {
  return (
    <ul className="divide-y">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => onSelect(item)}
            className="flex min-h-14 w-full cursor-pointer items-center gap-3 p-4 text-left transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="truncate font-bold">{item.storeName}</span>
                <Badge tone={item.status === 'disetujui' ? 'success' : item.status === 'menunggu_verifikasi' ? 'warning' : 'neutral'}>
                  {STATUS_LABELS[item.status]}
                </Badge>
                {item.isNewMarket && <Badge tone="outline">Lokasi baru</Badge>}
              </span>
              <span className="block truncate text-sm text-muted-foreground">
                {item.name} · {item.marketName}{item.stall ? ` · ${item.stall}` : ''}
              </span>
              <span className="block text-xs text-muted-foreground">Daftar {formatTime(item.createdAt)}</span>
              <RegistrationWarnings warnings={item.warnings} className="mt-2" />
            </span>
            <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          </button>
        </li>
      ))}
    </ul>
  );
}
