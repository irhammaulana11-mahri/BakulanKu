'use client';

import { ExternalLink } from 'lucide-react';
import { GOODS_LABELS } from '@/lib/goods';
import { formatTime } from './labels';
import type { Registration } from './registration-queue';

export function RegistrationDetails({ registration }: { registration: Registration }) {
  const details: [string, string][] = [
    ['Nama pendaftar', registration.name],
    ['Nomor WhatsApp', registration.phone],
    ['Lokasi', registration.isNewMarket ? `${registration.marketName}, ${registration.customMarketCity} (belum terdaftar)` : registration.marketName],
    ['Patokan / nomor lapak', registration.stall ?? 'Tidak diisi'],
    ['Jenis dagangan', GOODS_LABELS[registration.goodsCategory]],
    ['Kode referral', registration.referralCode ?? 'Tidak ada'],
    ['Waktu daftar', formatTime(registration.createdAt)],
  ];

  const location = registration.location;
  const osmUrl = location
    ? `https://www.openstreetmap.org/?mlat=${location.latitude}&mlon=${location.longitude}#map=18/${location.latitude}/${location.longitude}`
    : null;

  return (
    <dl className="divide-y rounded-2xl border bg-card px-4">
      {details.map(([label, value]) => (
        <div key={label} className="flex items-start justify-between gap-4 py-3">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="text-right text-sm font-semibold break-words">{value}</dd>
        </div>
      ))}
      <div className="flex items-center justify-between gap-4 py-2">
        <dt className="text-sm text-muted-foreground">Titik di peta</dt>
        <dd className="text-right text-sm font-semibold">
          {osmUrl ? (
            <a
              href={osmUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center gap-1.5 text-primary-strong underline underline-offset-4"
            >
              Lihat di peta
              <ExternalLink aria-hidden className="size-4" />
            </a>
          ) : (
            <span className="inline-flex min-h-12 items-center text-muted-foreground">Tanpa lokasi</span>
          )}
        </dd>
      </div>
    </dl>
  );
}
