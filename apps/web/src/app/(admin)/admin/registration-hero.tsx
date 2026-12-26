'use client';

import { MessageCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { STATUS_LABELS } from './labels';
import type { Registration } from './registration-queue';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'TK';
}

export function RegistrationHero({ registration }: { registration: Registration }) {
  const { storeName, status } = registration;
  const waDigits = registration.phone.replace(/\D/g, '');
  const waNumber = waDigits.startsWith('0') ? `62${waDigits.slice(1)}` : waDigits;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-surface p-4">
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-extrabold text-primary-strong"
        >
          {initials(storeName)}
        </span>
        <div className="min-w-0">
          <p className="truncate font-extrabold text-foreground">{storeName}</p>
          <Badge tone={status === 'menunggu_verifikasi' ? 'warning' : status === 'disetujui' ? 'success' : 'neutral'} className="mt-1">
            {STATUS_LABELS[status]}
          </Badge>
        </div>
      </div>

      <Button asChild variant="outline" className="gap-1.5 text-xs">
        <a href={`https://wa.me/${waNumber}`} target="_blank" rel="noreferrer">
          <MessageCircle aria-hidden className="size-4 text-success-strong" />
          Chat WA
        </a>
      </Button>
    </div>
  );
}
