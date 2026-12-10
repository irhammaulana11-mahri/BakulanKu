import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

/** Screen title with an optional back link and action on the right. */
export function PageHeader({ title, subtitle, backHref, action }: {
  title: string;
  subtitle?: ReactNode;
  backHref?: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex items-center gap-3 border-b border-border/70 pt-4 pb-3.5 mb-4">
      {backHref && (
        <Link
          href={backHref}
          aria-label="Kembali"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        {subtitle && <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{subtitle}</p>}
        <h1 className="text-2xl leading-tight font-extrabold tracking-tight break-words">{title}</h1>
      </div>
      {action}
    </header>
  );
}
