'use client';

export function RegistrationPhotoCard({ hasPhoto, photoUrl, onOpen }: { hasPhoto: boolean; photoUrl: string; onOpen: () => void }) {
  return (
    <div className="space-y-2 rounded-2xl border bg-card p-4">
      <p className="text-sm font-semibold text-foreground">Foto lapak</p>
      {hasPhoto ? (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => onOpen()}
            aria-label="Perbesar foto lapak"
            className="block min-h-12 w-full max-w-xs cursor-zoom-in overflow-hidden rounded-xl border border-border bg-surface text-left focus-visible:outline-2 focus-visible:outline-ring"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a private photo from our own API; next/image cannot fetch it */}
            <img
              src={photoUrl}
              alt="Foto lapak"
              className="max-h-56 w-full object-contain"
            />
          </button>
          <p className="text-xs text-muted-foreground">Ketuk foto untuk memperbesar.</p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Tidak ada foto</p>
      )}
    </div>
  );
}
