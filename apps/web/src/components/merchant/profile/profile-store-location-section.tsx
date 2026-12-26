'use client';

import { ChevronDown, ChevronUp, Crosshair, MapPin, RotateCcw, Save, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { ProfileSection } from '@/components/profile/profile-section';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { cn } from '@/lib/utils';

const LocationPickerMap = dynamic(
  () => import('@/components/profile/location-picker-map').then((m) => m.LocationPickerMap),
  { ssr: false, loading: () => <div className="h-64 w-full animate-pulse rounded-xl border bg-surface sm:h-72" /> },
);

export function StoreLocationSection({ latitude, longitude, accuracy, locating, isDirty, saving, onLocate, onClear, onPick, onLatitude, onLongitude, onReset }: {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  locating: boolean;
  isDirty: boolean;
  saving: boolean;
  onLocate: () => void;
  onClear: () => void;
  onPick: (lat: number, lng: number) => void;
  onLatitude: (value: number | null) => void;
  onLongitude: (value: number | null) => void;
  onReset: () => void;
}) {
  const [showManualCoords, setShowManualCoords] = useState(false);
  const hasCoords = latitude !== null && longitude !== null;

  return (
    <ProfileSection
      title="Lokasi & Titik Peta"
      description="Tandai lokasi lapak di Google Maps agar pembeli mudah menemukan lapak Anda pada mode peta Cari Lapak."
      meta={(
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold',
            hasCoords ? 'bg-success-soft text-success-strong' : 'bg-chip text-foreground',
          )}
        >
          <MapPin aria-hidden className="size-3.5" />
          {hasCoords ? 'Titik peta sudah ditandai' : 'Belum ada titik peta'}
        </span>
      )}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            loading={locating}
            onClick={onLocate}
            className="w-full gap-2 border border-border bg-card text-sm text-foreground hover:bg-surface sm:w-auto"
          >
            <Crosshair aria-hidden className="size-4 text-primary-strong" />
            Gunakan lokasi saat ini
          </Button>
          {hasCoords && (
            <Button
              type="button"
              variant="ghost"
              onClick={onClear}
              className="w-full gap-1.5 text-sm text-destructive hover:bg-primary-soft/40 sm:w-auto"
            >
              <Trash2 aria-hidden className="size-4" />
              Hapus titik
            </Button>
          )}
        </div>

        <LocationPickerMap
          latitude={latitude}
          longitude={longitude}
          accuracyMeters={accuracy}
          onChange={onPick}
        />
        {accuracy !== null && accuracy > 20 && (
          <p className="text-sm text-muted-foreground">
            GPS memperkirakan lokasi Anda meleset sampai {Math.round(accuracy)} meter (lingkaran di peta). Geser pin ke titik lapak yang sebenarnya.
          </p>
        )}

        <div>
          <button
            type="button"
            onClick={() => setShowManualCoords((prev) => !prev)}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 text-xs font-bold text-primary-strong underline-offset-4 hover:underline"
          >
            <span>{showManualCoords ? 'Sembunyikan koordinat manual' : 'Atur koordinat manual'}</span>
            {showManualCoords
              ? <ChevronUp aria-hidden className="size-3.5" />
              : <ChevronDown aria-hidden className="size-3.5" />}
          </button>

          {showManualCoords && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                label="Lintang (Latitude)"
                type="number"
                step="0.000001"
                placeholder="-7.257500"
                value={latitude ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  onLatitude(raw === '' ? null : Number(raw));
                }}
              />
              <TextField
                label="Bujur (Longitude)"
                type="number"
                step="0.000001"
                placeholder="112.752100"
                value={longitude ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  onLongitude(raw === '' ? null : Number(raw));
                }}
              />
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
          {isDirty && (
            <Button
              type="button"
              variant="outline"
              onClick={onReset}
              className="w-full gap-1.5 border border-border bg-card text-foreground hover:bg-surface sm:w-auto"
            >
              <RotateCcw aria-hidden className="size-4" />
              Reset
            </Button>
          )}
          <Button type="submit" loading={saving} disabled={!isDirty} className="w-full gap-2 sm:w-auto">
            <Save aria-hidden className="size-4" />
            Simpan Perubahan Lapak
          </Button>
        </div>
      </div>
    </ProfileSection>
  );
}
