import { MapPin, Truck } from 'lucide-react';
import Link from 'next/link';
import { SwitchField } from '@/components/ui/form-controls';
import { TextField } from '@/components/ui/text-field';
import { cn } from '@/lib/utils';

/** Courier delivery of the store: on or off, radius and fixed fee. */
export function DeliverySection({ enabled, hasCoords, radiusKm, fee, onEnabledChange, onRadiusChange, onFeeChange }: {
  enabled: boolean; hasCoords: boolean; radiusKm: string; fee: string;
  onEnabledChange: (checked: boolean) => void; onRadiusChange: (value: string) => void; onFeeChange: (value: string) => void;
}) {
  return (
    <div className="space-y-3 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Truck aria-hidden className="size-4 text-primary-strong" />
          <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
            Pengiriman Kurir Toko
          </p>
        </div>
        <span
          className={cn(
            'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
            enabled ? 'bg-success-soft text-success-strong' : 'bg-chip text-foreground',
          )}
        >
          {enabled ? 'Bisa kirim' : 'Ambil di lapak saja'}
        </span>
      </div>

      {!hasCoords && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface/70 px-3.5 py-2.5 text-xs">
          <span className="text-muted-foreground">
            Tandai titik koordinat lapak terlebih dahulu untuk mengaktifkan kirim pesanan.
          </span>
          <Link
            href="/pedagang/profil"
            className="inline-flex min-h-12 items-center gap-1 font-bold text-primary-strong underline-offset-4 hover:underline"
          >
            <MapPin aria-hidden className="size-3.5" />
            Atur di Profil Saya
          </Link>
        </div>
      )}

      <SwitchField
        label="Terima pesanan kirim"
        description="Pembeli dalam radius bisa memilih antar ke lokasi oleh kurir toko Anda."
        checked={enabled}
        disabled={!hasCoords}
        onChange={onEnabledChange}
      />

      {enabled && hasCoords && (
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface/50 p-4 sm:grid-cols-2">
          <TextField
            subtle
            label="Radius maksimal (km)"
            type="number"
            step="0.5"
            min="0.5"
            max="50"
            placeholder="Contoh: 3"
            value={radiusKm}
            onChange={(e) => onRadiusChange(e.target.value)}
            required
          />
          <TextField
            subtle
            label="Biaya kirim tetap (Rp, 0 = gratis)"
            type="number"
            step="500"
            min="0"
            placeholder="0"
            value={fee}
            onChange={(e) => onFeeChange(e.target.value)}
          />
        </div>
      )}
    </div>
  );
}
