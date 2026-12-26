'use client';

import { LAUNDRY_DURATION_MAX_HOURS, LAUNDRY_DURATION_MIN_HOURS, LAUNDRY_DURATION_PRESETS } from '@bakulanku/shared';
import { ChevronDown, Clock } from 'lucide-react';
import { FieldError } from '@/components/ui/form-controls';
import type { FormErrors, ProductForm } from '@/lib/products/form';
import { cn } from '@/lib/utils';
import type { SetProductForm } from './product-form-parts';

/** Optional service duration (laundry): collapsed unless the product already has one. */
export function ServiceDurationField({ form, setForm, errors, hasSavedDuration }: {
  form: ProductForm;
  setForm: SetProductForm;
  errors: FormErrors;
  hasSavedDuration: boolean;
}) {
  return (
      <details
        open={form.serviceDurationHours !== '' || hasSavedDuration}
        className="group rounded-xl border border-border bg-surface/50"
      >
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-sm font-bold text-foreground [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2">
            <Clock aria-hidden className="size-4 text-primary-strong" />
            <span>Durasi layanan (opsional)</span>
          </span>
          <ChevronDown aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 border-t p-4">
          <p className="text-xs text-muted-foreground">
            Khusus jasa seperti laundry: waktu selesai pesanan otomatis dihitung dari jam sekarang ditambah durasi ini.
          </p>
          <div className="flex flex-wrap gap-2">
            {LAUNDRY_DURATION_PRESETS.map((preset) => {
              const selected = form.serviceDurationHours.trim() === String(preset.hours);
              return (
                <button
                  key={preset.hours}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, serviceDurationHours: String(preset.hours) }))}
                  className={cn(
                    'inline-flex min-h-12 cursor-pointer items-center rounded-xl border px-3 text-xs font-bold transition-colors',
                    selected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-foreground hover:bg-surface',
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
            {form.serviceDurationHours.trim() !== '' && (
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, serviceDurationHours: '' }))}
                className="inline-flex min-h-12 cursor-pointer items-center rounded-xl border border-border bg-card px-3 text-xs font-semibold text-muted-foreground hover:bg-surface hover:text-foreground"
              >
                Kosongkan
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="service-duration-hours" className="block text-xs font-semibold text-foreground">
              Atau isi manual (jam)
            </label>
            <input
              id="service-duration-hours"
              type="number"
              inputMode="numeric"
              min={LAUNDRY_DURATION_MIN_HOURS}
              max={LAUNDRY_DURATION_MAX_HOURS}
              step={1}
              value={form.serviceDurationHours}
              onChange={(e) => setForm((f) => ({ ...f, serviceDurationHours: e.target.value }))}
              placeholder="Contoh: 48 (kosongkan bila bukan jasa)"
              className="min-h-12 w-full rounded-xl border border-border bg-card px-3 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
            <FieldError>{errors.serviceDurationHours}</FieldError>
          </div>
        </div>
      </details>
  );
}
