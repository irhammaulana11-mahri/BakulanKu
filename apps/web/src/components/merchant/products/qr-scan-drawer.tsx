'use client';

import { Camera, ImageUp, QrCode } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
}

const FORMATS = ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e'];

function getDetector(): BarcodeDetectorLike | null {
  if (typeof window === 'undefined') return null;
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!ctor) return null;
  try {
    return new ctor({ formats: FORMATS });
  } catch {
    return new ctor();
  }
}

export function QrScanDrawer({
  open,
  onOpenChange,
  onDetected,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDetected: (code: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [supported, setSupported] = useState(true);
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');

    const detector = getDetector();
    if (!detector) {
      setSupported(false);
      return;
    }
    setSupported(true);

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Kamera tidak tersedia di browser ini. Anda bisa memindai dari foto atau ketik kode secara manual.');
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;

    async function startCamera() {
      setScanning(true);
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        timer = setInterval(async () => {
          const video = videoRef.current;
          if (!video || video.readyState < 2 || !detector) return;
          try {
            const results = await detector.detect(video);
            const raw = results[0]?.rawValue?.trim();
            if (raw) {
              onDetected(raw);
              onOpenChange(false);
            }
          } catch {
            // Ignore transient frame decode failures.
          }
        }, 350);
      } catch {
        if (!cancelled) {
          setError('Izin kamera ditolak atau kamera sedang dipakai aplikasi lain.');
        }
      } finally {
        if (!cancelled) setScanning(false);
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [open, onDetected, onOpenChange]);

  async function scanFromFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    const detector = getDetector();
    if (!detector) {
      setError('Browser ini belum mendukung pemindaian QR/Barcode otomatis. Silakan ketik kode secara manual.');
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const results = await detector.detect(bitmap);
      bitmap.close();
      const raw = results[0]?.rawValue?.trim();
      if (!raw) {
        setError('Kode QR atau barcode tidak terbaca pada gambar tersebut. Coba foto yang lebih jelas.');
        return;
      }
      onDetected(raw);
      onOpenChange(false);
    } catch {
      setError('Gambar gagal dipindai. Coba gambar lain.');
    }
  }

  return (
    <PreviewDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Scan QR / Barcode Barang"
      subtitle="Arahkan kamera ke kode QR atau barcode kemasan barang."
      footer={(
        <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => onOpenChange(false)}>
          Tutup
        </Button>
      )}
    >
      <div className="space-y-4">
        <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border bg-surface">
          {supported ? (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="size-full object-cover"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-dashed border-primary/80"
              />
              {scanning && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface/80 text-xs font-semibold text-muted-foreground">
                  <Camera className="size-6 animate-pulse text-primary-strong" />
                  Menyalakan kamera…
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 p-6 text-center">
              <QrCode aria-hidden className="size-10 text-muted-foreground" />
              <p className="text-sm font-bold text-foreground">Pemindai kamera belum didukung browser ini</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Gunakan Chrome di Android atau ketik kode barcode/QR secara manual di form barang.
              </p>
            </div>
          )}
        </div>

        <FormError message={error} />

        {supported && (
          <div className="flex items-center justify-between gap-3 rounded-xl border bg-surface p-3.5">
            <span className="text-xs text-muted-foreground">Atau pindai dari foto galeri:</span>
            <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} className="shrink-0 gap-1.5">
              <ImageUp aria-hidden className="size-4" />
              Pilih gambar
            </Button>
            <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => void scanFromFile(e)} />
          </div>
        )}
      </div>
    </PreviewDrawer>
  );
}
