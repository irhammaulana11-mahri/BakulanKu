'use client';

import { Camera } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { PreviewDrawer } from '@/components/ui/preview-drawer';

interface Detector {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
}
type DetectorClass = new (options?: { formats?: string[] }) => Detector;

const detectorClass = (): DetectorClass | null =>
  typeof window === 'undefined' ? null : ((window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector ?? null);

/**
 * Reads a barcode with the phone's camera, where the browser can (Chrome on Android). Where it cannot, the button is not shown:
 * a barcode scanner that types, or the keyboard, still works in the search box.
 */
export function BarcodeScanner({ onScan }: { onScan: (code: string) => void }) {
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => setAvailable(detectorClass() !== null), []);
  if (!available) return null;
  return (
    <>
      <Button type="button" variant="outline" size="lg" onClick={() => setOpen(true)}>
        <Camera aria-hidden />Scan barcode
      </Button>
      <PreviewDrawer open={open} onOpenChange={setOpen} title="Scan barcode" subtitle="Arahkan kamera ke barcode barang">
        {open && <CameraView onCode={(code) => { setOpen(false); onScan(code); }} />}
      </PreviewDrawer>
    </>
  );
}

function CameraView({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const Detector = detectorClass()!;
    const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });

    async function look() {
      if (stopped || !video.current) return;
      try {
        const found = video.current.readyState >= 2 ? await detector.detect(video.current) : [];
        const code = found[0]?.rawValue;
        if (code) { onCode(code); return; }
      } catch { /* a frame that cannot be read: try the next one */ }
      timer = setTimeout(() => void look(), 250);
    }

    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then((media) => {
      if (stopped) { media.getTracks().forEach((t) => t.stop()); return; }
      stream = media;
      if (video.current) {
        video.current.srcObject = media;
        void video.current.play();
      }
      void look();
    }).catch(() => setProblem('Kamera tidak bisa dibuka. Izinkan kamera untuk BakulanKu di pengaturan browser, atau ketik kode barcode di kolom cari.'));

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);

  return (
    <div className="flex flex-col gap-3 p-5">
      <video ref={video} muted playsInline className="aspect-[4/3] w-full rounded-xl bg-foreground object-cover" />
      <FormError message={problem ?? undefined} />
    </div>
  );
}
