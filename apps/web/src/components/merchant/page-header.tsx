import { ChevronLeft } from 'lucide-react';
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
    <header className="flex items-center gap-3 pt-4 pb-3">
      {backHref && (
        <Link
          href={backHref}
          aria-label="Kembali"
          className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg bg-chip text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ChevronLeft aria-hidden className="size-6" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        <h1 className="text-2xl leading-tight font-extrabold break-words">{title}</h1>
      </div>
      {action}
    </header>
  );
}
