'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Buttons pinned to the bottom of the sheet. */
  footer?: ReactNode;
  className?: string;
}

/**
 * Bottom sheet on the native modal <dialog>: the page behind is inert, Esc closes, focus returns
 * to the opener. Tab is kept inside the sheet so keyboard users never land behind it.
 */
export function Sheet({ open, onOpenChange, title, description, children, footer, className }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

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
      aria-describedby={description ? descriptionId : undefined}
      // Esc fires "cancel"; let the parent own the state instead of the browser.
      onCancel={(event) => {
        event.preventDefault();
        onOpenChange(false);
      }}
      onClose={() => open && onOpenChange(false)}
      // A tap on the dimmed backdrop lands on the dialog element itself.
      onClick={(event) => event.target === event.currentTarget && onOpenChange(false)}
      onKeyDown={trapTab}
      className={cn(
        'fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[85dvh] w-full max-w-md overflow-hidden rounded-t-2xl bg-card p-0 text-card-foreground',
        'md:inset-y-0 md:my-auto md:h-fit md:max-w-lg md:rounded-2xl md:shadow-2xl',
        'backdrop:bg-foreground/60 open:flex open:flex-col open:animate-in open:slide-in-from-bottom',
        className,
      )}
    >
      <div className="flex items-start gap-2 border-b px-4 pt-3 pb-2">
        <div className="flex-1 pt-2">
          <h2 id={titleId} className="text-lg font-extrabold sm:text-xl">{title}</h2>
          {description && <p id={descriptionId} className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Tutup"
          className="-mr-2 inline-flex size-12 shrink-0 items-center justify-center rounded-lg text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X aria-hidden className="size-6" />
        </button>
      </div>
      <div tabIndex={0} className="flex-1 overflow-y-auto px-4 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">{children}</div>
      {footer && <div className="flex flex-col gap-2 border-t px-4 py-3">{footer}</div>}
    </dialog>
  );
}
