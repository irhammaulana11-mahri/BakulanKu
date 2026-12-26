'use client';

import { Clock, Store } from 'lucide-react';
import { useEffect, useState } from 'react';

export function LiveStoreClock({ storeName }: { storeName: string }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const dateText = now
    ? new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(now)
    : '—';
  const timeText = now
    ? new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(now)
    : '--.--.--';

  return (
    <div className="flex flex-col items-start gap-0.5 rounded-xl border border-border bg-surface/70 px-3.5 py-2 text-left sm:items-end sm:text-right">
      <p className="inline-flex items-center gap-1.5 text-sm font-extrabold text-foreground">
        <Store className="size-3.5 shrink-0 text-primary-strong" aria-hidden="true" />
        <span>{storeName}</span>
      </p>
      <p className="inline-flex items-center gap-1.5 text-xs font-medium tabular-nums text-muted-foreground">
        <Clock className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{dateText} · {timeText}</span>
      </p>
    </div>
  );
}
