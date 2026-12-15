'use client';

import { Camera, RefreshCw } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { ApiError, ConnectionError, api, errorMessage } from '@/lib/api';
import { StallPhotoError, prepareStallPhoto, type StallPhotoBody } from '@/lib/stall-photo';

interface Props {
  registrationId: string;
  initialError?: string;
  onUploaded: () => Promise<void>;
  onBack: () => void;
}

function uploadErrorMessage(failure: unknown): string {
  if (failure instanceof StallPhotoError) return failure.message;
  if (failure instanceof ConnectionError) return failure.message;
  if (failure instanceof ApiError) {
    if (failure.code === 'foto_terlalu_besar' || failure.status === 413) {
      return 'Ukuran foto terlalu besar (maksimal 5 MB). Pilih foto yang lebih kecil.';
    }
    if (failure.code === 'foto_tidak_valid') {
      return failure.message || 'Berkas ini bukan foto yang bisa dibaca. Pilih foto lain.';
    }
    return failure.message;
  }
  return errorMessage(failure);
}

/** Step 2: one photo of the merchant's stall, resized client-side before sending to the API. */
export function StallPhotoStep({ registrationId, initialError, onUploaded, onBack }: Props) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [prepared, setPrepared] = useState<{ body: StallPhotoBody; previewUrl: string }>();
  const [preparing, setPreparing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  const [error, setError] = useState<string | undefined>(initialError);

  useEffect(() => {
    const url = prepared?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [prepared?.previewUrl]);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(undefined);
    setPreparing(true);
    try {
      const next = await prepareStallPhoto(file);
      setPrepared(next);
      setUploaded(false);
    } catch (failure) {
      setError(uploadErrorMessage(failure));
    } finally {
      setPreparing(false);
    }
  }

  async function submitPhoto() {
    if (!prepared || uploading || preparing) return;
    setError(undefined);
    setUploading(true);
    try {
      if (!uploaded) {
        await api.request('merchantRegistrationPhoto', {
          params: { registrationId },
          body: prepared.body,
        });
        setUploaded(true);
      }
      await onUploaded();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'foto_belum_ada') {
        setUploaded(false);
      }
      setError(uploadErrorMessage(failure));
    } finally {
      setUploading(false);
    }
  }

  const busy = preparing || uploading;

  return (
    <div className="flex flex-col gap-4">
      <div className="space-y-1">
        <p className="text-base font-bold text-foreground">Unggah foto lapak Anda</p>
        <p className="text-sm text-muted-foreground">
          Foto lapak hanya dilihat tim BakulanKu untuk memastikan lapak Anda nyata. Tidak tampil di toko. Setelah foto terkirim, kami kirim kode lewat WhatsApp.
        </p>
      </div>

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Foto lapak"
        disabled={busy}
        onChange={handleFile}
        className="hidden"
      />

      {prepared ? (
        <div className="space-y-3 rounded-2xl border border-border bg-surface/60 p-4">
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private photo from our own API; next/image cannot fetch it */}
            <img
              src={prepared.previewUrl}
              alt="Pratinjau foto lapak"
              className="mx-auto max-h-64 w-full object-contain"
            />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="w-full sm:w-auto"
            >
              <RefreshCw aria-hidden />
              Ganti foto
            </Button>
            <Button
              type="button"
              size="lg"
              loading={uploading}
              disabled={preparing}
              onClick={submitPhoto}
              className="w-full sm:flex-1"
            >
              Kirim foto &amp; lanjut
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-border bg-surface/60 px-4 py-6 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-strong">
            <Camera aria-hidden className="size-6" />
          </span>
          <p className="text-sm text-muted-foreground">
            Ambil foto tampak depan lapak Anda. Ukuran foto akan disesuaikan otomatis.
          </p>
          <Button
            type="button"
            variant="outline"
            loading={preparing}
            onClick={() => inputRef.current?.click()}
            className="w-full sm:w-auto"
          >
            <Camera aria-hidden />
            Pilih atau ambil foto lapak
          </Button>
        </div>
      )}

      <FormError message={error} />

      <Button type="button" variant="ghost" disabled={busy} onClick={onBack} className="self-start">
        Ubah data
      </Button>
    </div>
  );
}
