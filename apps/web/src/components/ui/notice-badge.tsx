'use client';

import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Floating notification badge rendered at the top-right corner for CRUD and status feedback.
 * Replaces inline body banners with a crisp, dismissible toast badge.
 */
export function NoticeBadge({
  message,
  tone = 'success',
  onDismiss,
  inline = false,
  autoHideMs,
  className,
}: {
  message?: string | null;
  tone?: 'success' | 'info' | 'error';
  onDismiss?: () => void;
  inline?: boolean;
  autoHideMs?: number;
  className?: string;
}) {
  const [dismissedMsg, setDismissedMsg] = useState<string | null>(null);

  const dismiss = useCallback(() => {
    if (message) setDismissedMsg(message);
    onDismiss?.();
  }, [message, onDismiss]);

  useEffect(() => {
    if (!message) {
      setDismissedMsg(null);
      return;
    }
    setDismissedMsg(null);
    const delay = autoHideMs ?? (tone === 'success' ? 5000 : 0);
    if (delay <= 0) return;
    const timer = window.setTimeout(() => {
      dismiss();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [message, tone, autoHideMs, dismiss]);

  if (!message || dismissedMsg === message) return null;

  const isSuccess = tone === 'success';
  const isError = tone === 'error';
  const Icon = isError ? CircleAlert : isSuccess ? CheckCircle2 : Info;

  return (
    <div
      className={cn(
        inline
          ? 'flex flex-wrap items-center'
          : 'pointer-events-none fixed top-4 right-4 z-[100] flex max-w-sm justify-end pl-4',
        className,
      )}
    >
      <span
        role={isError ? 'alert' : 'status'}
        aria-live="polite"
        className={cn(
          'pointer-events-auto inline-flex items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-xs font-bold shadow-lg sm:text-sm',
          isError
            ? 'border-destructive/35 bg-card text-destructive'
            : isSuccess
              ? 'border-success/25 bg-success-soft text-success-strong'
              : 'border-primary/25 bg-primary-soft text-primary-strong',
        )}
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="leading-snug">{message}</span>
        <button
          type="button"
          aria-label="Tutup notifikasi"
          onClick={dismiss}
          className="-my-2 -mr-2 ml-1 inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      </span>
    </div>
  );
}
