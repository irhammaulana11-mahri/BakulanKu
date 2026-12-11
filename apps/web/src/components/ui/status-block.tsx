import { CircleAlert, CircleCheck, Inbox, LoaderCircle, WifiOff, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StatusKind = 'empty' | 'loading' | 'error' | 'offline' | 'success';

const kinds: Record<StatusKind, { icon: LucideIcon; iconClass: string; role?: 'status' | 'alert' }> = {
  empty: { icon: Inbox, iconClass: 'text-muted-foreground' },
  loading: { icon: LoaderCircle, iconClass: 'animate-spin text-primary-strong', role: 'status' },
  error: { icon: CircleAlert, iconClass: 'text-destructive', role: 'alert' },
  offline: { icon: WifiOff, iconClass: 'text-destructive', role: 'alert' },
  success: { icon: CircleCheck, iconClass: 'text-success', role: 'status' },
};

interface StatusBlockProps {
  kind: StatusKind;
  title: string;
  description?: string;
  /** Usually one Button, e.g. "Coba lagi". */
  action?: ReactNode;
  className?: string;
}

/** Whole-area message for empty lists, loading skeletons, errors and lost connection. */
export function StatusBlock({ kind, title, description, action, className }: StatusBlockProps) {
  const { icon: Icon, iconClass, role } = kinds[kind];

  if (kind === 'loading') {
    return (
      <div
        role="status"
        aria-busy="true"
        className={cn('space-y-4 rounded-2xl border bg-card p-6 shadow-card', className)}
      >
        <div className="flex items-center gap-3">
          <Icon aria-hidden className={cn('size-5 shrink-0', iconClass)} />
          <p className="text-sm font-bold text-muted-foreground">{title}</p>
        </div>
        <div aria-hidden className="space-y-3 motion-safe:animate-pulse">
          <div className="h-4 w-2/3 rounded-lg bg-surface" />
          <div className="h-4 w-full rounded-lg bg-surface" />
          <div className="h-4 w-4/5 rounded-lg bg-surface" />
        </div>
      </div>
    );
  }

  return (
    <div
      role={role}
      className={cn('flex flex-col items-center gap-2.5 rounded-2xl border bg-card px-6 py-10 text-center shadow-card', className)}
    >
      <Icon aria-hidden className={cn('size-10', iconClass)} />
      <p className="text-lg font-extrabold">{title}</p>
      {description && <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{description}</p>}
      {action && <div className="mt-2 w-full max-w-xs [&>*]:w-full">{action}</div>}
    </div>
  );
}
