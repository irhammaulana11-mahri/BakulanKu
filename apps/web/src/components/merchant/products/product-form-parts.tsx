'use client';

import type { ProductKind } from '@bakulanku/shared';
import { Carrot, Check, Package, Scale } from 'lucide-react';
import { useState } from 'react';
import { FieldError } from '@/components/ui/form-controls';
import { TextField } from '@/components/ui/text-field';
import { baseUnitChoices, type ProductForm } from '@/lib/products/form';
import { cn } from '@/lib/utils';
import { useSay } from '../merchant-store';

export type SetProductForm = (update: (form: ProductForm) => ProductForm) => void;

const KINDS: { value: ProductKind; title: string; text: string; icon: typeof Scale }[] = [
  { value: 'timbang', title: 'Timbang', text: 'Dijual per kg, harganya bisa berubah tiap hari. Misal cabai, daging, beras curah.', icon: Scale },
  { value: 'satuan', title: 'Satuan atau ikat', text: 'Dijual per ikat, butir, atau buah, harganya bisa berubah tiap hari. Misal kangkung, kelapa.', icon: Carrot },
  { value: 'kemasan', title: 'Kemasan', text: 'Harga tetap dan stoknya dicatat. Misal sabun, kopi sachet, minyak 2 liter.', icon: Package },
];
const OTHER = 'lainnya';

export function KindChoice({ value, onChange, error }: { value: ProductKind | null; onChange: (kind: ProductKind) => void; error?: string }) {
  const say = useSay();
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-1 text-base font-extrabold sm:text-lg">{say('Jenis barang')}</legend>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {KINDS.map(({ value: kind, title, text, icon: Icon }) => (
          <label
            key={kind}
            className={cn(
              'relative flex min-h-16 cursor-pointer flex-col gap-2 rounded-xl border p-3.5 transition-colors',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
              value === kind ? 'border-primary bg-primary-soft/80 shadow-xs' : 'border-border bg-surface hover:bg-card',
            )}
          >
            <div className="flex items-center gap-2">
              <Icon aria-hidden className="size-5 shrink-0 text-primary-strong" />
              <span className="font-bold">{title}</span>
            </div>
            <span className="text-xs leading-relaxed text-muted-foreground">{text}</span>
            <input
              type="radio"
              name="jenis"
              value={kind}
              checked={value === kind}
              onChange={() => onChange(kind)}
              className="absolute -inset-0.5 cursor-pointer appearance-none rounded-xl opacity-0"
            />
          </label>
        ))}
      </div>
      <FieldError>{error}</FieldError>
    </fieldset>
  );
}

/** Base unit: one tap on a usual unit, or type another one. Tobacco has no free choice. */
export function UnitPicker({ form, tobacco, onUnit, error }: { form: ProductForm; tobacco: boolean; onUnit: (unit: string) => void; error?: string }) {
  const choices = baseUnitChoices(form.kind!, tobacco);
  const [other, setOther] = useState(!choices.includes(form.unit) && form.unit !== '');
  const options = [...choices.map((u) => ({ value: u, label: u })), ...(tobacco ? [] : [{ value: OTHER, label: 'Lainnya' }])];
  const selected = other ? OTHER : choices.includes(form.unit) ? form.unit : '';

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-semibold text-foreground">Dijual per</legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Dijual per">
        {options.map((opt) => {
          const active = selected === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                setOther(opt.value === OTHER);
                onUnit(opt.value === OTHER ? '' : opt.value);
              }}
              className={cn(
                'inline-flex min-h-12 min-w-12 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm transition-colors',
                active
                  ? 'border-primary bg-primary-soft font-bold text-primary-strong'
                  : 'border-border bg-card font-medium text-foreground hover:bg-surface',
              )}
            >
              {active && <Check aria-hidden className="size-3.5 shrink-0" />}
              {opt.label}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">Satuan terkecil yang dijual. Stok dihitung dalam satuan ini.</p>
      {!other && <FieldError>{error}</FieldError>}
      {other && (
        <TextField
          subtle
          label="Nama satuan"
          value={form.unit}
          onChange={(e) => onUnit(e.target.value)}
          error={error}
          placeholder="Misal: ekor"
        />
      )}
    </fieldset>
  );
}
