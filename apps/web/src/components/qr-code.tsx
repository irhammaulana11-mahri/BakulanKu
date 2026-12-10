'use client';

import { useMemo } from 'react';
import { encodeQr } from '@/lib/qr';

/** Draws `value` as a QR code: dark on white with a quiet zone, so phone cameras read it on any theme. */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const drawing = useMemo(() => {
    try {
      const modules = encodeQr(value);
      const quiet = 4;
      const size = modules.length + quiet * 2;
      const path = modules.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + quiet} ${y + quiet}h1v1h-1z` : ''))).join('');
      return { size, path };
    } catch {
      return null;
    }
  }, [value]);
  if (!drawing) return null;
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${drawing.size} ${drawing.size}`} shapeRendering="crispEdges" className={className ?? 'w-full max-w-64 rounded-lg border bg-white'}>
      <rect width={drawing.size} height={drawing.size} fill="#fff" />
      <path d={drawing.path} fill="#000" />
    </svg>
  );
}
