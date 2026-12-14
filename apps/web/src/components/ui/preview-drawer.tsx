'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface PreviewDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/**
 * Responsive slide-over detail preview drawer:
 * - Mobile (< 768px): slides up as a bottom sheet.
 * - Tablet & Desktop (768px+): slides in from the right as a full-height side drawer.
 */
export function PreviewDrawer({
  open,
  onOpenChange,
  title,
  subtitle,
  children,
  footer,
  className,
}: PreviewDrawerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const subtitleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      document.documentElement.style.overflow = 'hidden';
    } else if (!open && dialog.open) {
      dialog.close();
    }
    if (!open) document.documentElement.style.overflow = '';
  }, [open]);

  useEffect(() => () => {
    document.documentElement.style.overflow = '';
  }, []);

  function trapTab(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onOpenChange(false);
      }}
      onClose={() => open && onOpenChange(false)}
      onClick={(event) => event.target === event.currentTarget && onOpenChange(false)}
      onKeyDown={trapTab}
      className={cn(
        'fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full overflow-hidden rounded-t-2xl bg-card p-0 text-card-foreground shadow-2xl',
        'md:inset-y-0 md:right-0 md:left-auto md:h-dvh md:max-h-dvh md:max-w-xl md:rounded-none md:rounded-l-2xl',
        'backdrop:bg-foreground/55 backdrop:backdrop-blur-xs open:flex open:flex-col',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3 border-b bg-card px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-lg font-extrabold leading-snug break-words sm:text-xl">{title}</h2>
          {subtitle && <p id={subtitleId} className="mt-0.5 text-xs leading-relaxed text-muted-foreground break-words sm:text-sm">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Tutup pratinjau"
          className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>

      <div tabIndex={0} className="flex-1 overflow-y-auto px-5 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">{children}</div>

      {footer && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-surface/60 px-5 py-3.5">
          {footer}
        </div>
      )}
    </dialog>
  );
}
