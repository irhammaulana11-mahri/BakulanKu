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

/** Whole-area message for empty lists, loading, errors and lost connection. */
export function StatusBlock({ kind, title, description, action, className }: StatusBlockProps) {
  const { icon: Icon, iconClass, role } = kinds[kind];
  return (
    <div
      role={role}
      aria-busy={kind === 'loading' || undefined}
      className={cn('flex flex-col items-center gap-2 rounded-lg border bg-card px-4 py-8 text-center', className)}
    >
      <Icon aria-hidden className={cn('size-10', iconClass)} />
      <p className="text-lg font-bold">{title}</p>
      {description && <p className="max-w-xs text-base text-muted-foreground">{description}</p>}
      {action && <div className="mt-2 w-full max-w-xs [&>*]:w-full">{action}</div>}
    </div>
  );
}
