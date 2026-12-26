'use client';

import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

export function RegistrationPhotoDialog({ open, onOpenChange, storeName, photoUrl }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeName: string;
  photoUrl: string;
}) {
  const photoDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = photoDialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={photoDialogRef}
      aria-label="Foto lapak diperbesar"
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onOpenChange(false);
      }}
      // React lets a nested dialog's close event reach the sheet around it, which would close the sheet too.
      onClose={(event) => {
        event.stopPropagation();
        onOpenChange(false);
      }}
      onClick={(event) => event.target === event.currentTarget && onOpenChange(false)}
      className="m-auto max-h-[90dvh] max-w-2xl overflow-hidden rounded-2xl border border-border bg-card p-3 text-card-foreground shadow-2xl backdrop:bg-foreground/70"
    >
      <div className="flex items-center justify-between gap-2 pb-2">
        <p className="text-sm font-bold">Foto lapak — {storeName}</p>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Tutup foto lapak"
          className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted-foreground hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- a private photo from our own API; next/image cannot fetch it */}
      <img
        src={photoUrl}
        alt="Foto lapak"
        className="max-h-[75dvh] w-full rounded-xl bg-surface object-contain"
      />
    </dialog>
  );
}
