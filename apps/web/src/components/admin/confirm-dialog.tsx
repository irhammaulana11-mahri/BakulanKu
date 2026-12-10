'use client';

import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

interface Props {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'destructive';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Reusable custom confirmation alert modal for admin actions (approvals, rejections, sign-out).
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Ya, lanjutkan',
  cancelLabel = 'Batal',
  tone = 'default',
  loading = false,
  onConfirm,
  onCancel,
}: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !loading) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        aria-hidden
        onClick={() => !loading && onCancel()}
        className="fixed inset-0 bg-foreground/50 backdrop-blur-xs"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        className="relative z-10 w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl"
      >
        <button
          type="button"
          aria-label="Tutup dialog"
          disabled={loading}
          onClick={onCancel}
          className="absolute top-4 right-4 flex size-12 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground disabled:opacity-50"
        >
          <X aria-hidden className="size-4" />
        </button>

        <div className="flex items-start gap-3.5">
          <span
            className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${
              tone === 'destructive'
                ? 'bg-primary-soft text-primary-strong'
                : 'bg-success-soft text-success-strong'
            }`}
          >
            {tone === 'destructive' ? (
              <AlertTriangle aria-hidden className="size-5" />
            ) : (
              <CheckCircle2 aria-hidden className="size-5" />
            )}
          </span>
          <div className="space-y-1 pr-6">
            <h2 id="confirm-dialog-title" className="text-lg font-extrabold leading-snug">
              {title}
            </h2>
            <p id="confirm-dialog-desc" className="text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={loading} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={tone === 'destructive' ? 'destructive' : 'default'}
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
