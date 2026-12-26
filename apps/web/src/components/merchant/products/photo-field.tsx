'use client';

import { Camera, ImageIcon, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/form-controls';
import { PhotoError, shrinkPhoto } from '@/lib/products/photo';
import { cn } from '@/lib/utils';

/** What the person did with the photo, not yet sent: a new picture (already shrunk), or removing the one that is there. */
export interface PhotoDraft {
  blob: Blob | null;
  remove: boolean;
}
export const noPhotoChange: PhotoDraft = { blob: null, remove: false };

/** The photo of a product, optional. `currentUrl` is the photo the product has now (null without one). */
export function PhotoField({ currentUrl, draft, onChange, disabled }: {
  currentUrl: string | null;
  draft: PhotoDraft;
  onChange: (draft: PhotoDraft) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useMemo(() => (draft.blob ? URL.createObjectURL(draft.blob) : null), [draft.blob]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const shown = preview ?? (draft.remove ? null : currentUrl);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    setWorking(true);
    try {
      onChange({ blob: await shrinkPhoto(file), remove: false });
    } catch (failure) {
      setError(failure instanceof PhotoError ? failure.message : 'Foto tidak bisa dibaca. Coba foto lain.');
    } finally {
      setWorking(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id={`${id}-title`} className="text-sm font-semibold text-foreground">
          Foto barang <span className="font-normal text-muted-foreground">(opsional)</span>
        </h2>
        {draft.blob && <Badge tone="success">Siap diunggah</Badge>}
      </div>
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border/80 bg-surface/50 p-3.5">
        <button
          type="button"
          disabled={disabled || working}
          onClick={() => inputRef.current?.click()}
          className={cn(
            'group flex size-24 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl bg-card transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50',
            shown ? 'border border-border' : 'border border-dashed border-border hover:border-primary/60 hover:bg-surface',
          )}
        >
          {shown ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- the picture comes from our own API (or a local preview), at a fixed small size */}
              <img src={shown} alt="Foto barang" width={96} height={96} className="size-full object-cover" />
              <span className="sr-only">Ganti foto barang</span>
            </>
          ) : (
            <div className="flex flex-col items-center gap-1 text-muted-foreground group-hover:text-primary-strong">
              <ImageIcon aria-hidden className="size-7" />
              <span className="text-[11px] font-medium">Pilih foto barang</span>
            </div>
          )}
        </button>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          disabled={disabled || working}
          onChange={(event) => void choose(event)}
        />
        {/* `capture` opens the camera itself; without it many Android phones offer only the gallery. */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          disabled={disabled || working}
          onChange={(event) => void choose(event)}
        />

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={disabled || working}
              onClick={() => cameraRef.current?.click()}
              className="gap-1.5 border border-border bg-card text-foreground hover:bg-surface"
            >
              <Camera aria-hidden className="size-4" />
              {working ? 'Memproses foto…' : 'Ambil foto'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={disabled || working}
              onClick={() => inputRef.current?.click()}
              className="gap-1.5 border border-border bg-card text-foreground hover:bg-surface"
            >
              <ImageIcon aria-hidden className="size-4" />
              Dari galeri
            </Button>
            {shown && (
              <Button
                type="button"
                variant="outline"
                disabled={disabled || working}
                onClick={() => {
                  setError(null);
                  onChange({ blob: null, remove: Boolean(currentUrl) });
                }}
                className="gap-1.5 border border-border bg-card text-destructive hover:bg-primary-soft/40"
              >
                <Trash2 aria-hidden className="size-4" />
                Hapus foto
              </Button>
            )}
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {shown
              ? 'Ambil foto baru atau pilih dari galeri bila ingin mengganti.'
              : 'Foto dikecilkan otomatis di perangkat Anda supaya hemat kuota.'}
          </p>
        </div>
      </div>
      <FieldError>{error ?? undefined}</FieldError>
    </section>
  );
}
