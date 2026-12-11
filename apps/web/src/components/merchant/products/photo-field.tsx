'use client';

import { Camera, ImageIcon, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type ChangeEvent } from 'react';
import { buttonVariants } from '@/components/ui/button';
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
      <h3 id={`${id}-title`} className="text-base font-semibold">Foto barang <span className="font-normal text-muted-foreground">(boleh dikosongkan)</span></h3>
      <div className="flex items-center gap-3">
        <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border-2 border-border bg-surface">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element -- the picture comes from our own API (or a local preview), at a fixed small size
            <img src={shown} alt="Foto barang" width={96} height={96} className="size-full object-cover" />
          ) : (
            <ImageIcon aria-hidden className="size-8 text-muted-foreground" />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <label
            className={cn(
              buttonVariants({ variant: 'outline' }), 'relative cursor-pointer',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
              (disabled || working) && 'pointer-events-none opacity-50',
            )}
          >
            <Camera aria-hidden />
            {working ? 'Mengecilkan foto...' : shown ? 'Ganti foto' : 'Pilih foto'}
            <input type="file" accept="image/*" className="absolute -inset-0.5 cursor-pointer opacity-0" disabled={disabled || working} onChange={(event) => void choose(event)} />
          </label>
          {shown && (
            <Button type="button" variant="ghost" disabled={disabled || working} onClick={() => { setError(null); onChange({ blob: null, remove: Boolean(currentUrl) }); }}>
              <Trash2 aria-hidden />Hapus foto
            </Button>
          )}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">Dari kamera atau galeri. Foto dikecilkan dulu di HP Anda supaya hemat kuota.</p>
      <FieldError>{error ?? undefined}</FieldError>
    </section>
  );
}
