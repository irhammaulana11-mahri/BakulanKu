'use client';

import { formatRupiah } from '@bakulanku/shared';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AmountField, RupiahField, SwitchField } from '@/components/ui/form-controls';
import { TextField } from '@/components/ui/text-field';
import {
  newUnit, suggestUnitPrice, type FormContext, type FormErrors, type ProductForm, type UnitDraft, type WholesaleDraft,
} from '@/lib/products/form';
import type { SetProductForm } from './product-form-parts';

export function WholesaleFields({ prefix, value, onChange, unit, fractions, errors }: {
  prefix: string;
  value: WholesaleDraft | null;
  onChange: (value: WholesaleDraft | null) => void;
  unit: string;
  fractions: boolean;
  errors: FormErrors;
}) {
  return (
    <div className="flex flex-col gap-3">
      <SwitchField
        label={`Ada harga grosir per ${unit || 'satuan'}`}
        description="Lebih murah bila pembeli mengambil banyak."
        checked={value !== null}
        onChange={(on) => onChange(on ? { price: null, minQuantity: '' } : null)}
      />
      {value && (
        <div className="grid grid-cols-1 gap-4 rounded-xl border bg-surface/60 p-4 sm:grid-cols-2">
          <RupiahField label="Harga grosir" value={value.price} onChange={(price) => onChange({ ...value, price })} error={errors[`${prefix}.price`]} />
          <AmountField
            label="Berlaku mulai beli"
            unit={unit}
            fractions={fractions}
            value={value.minQuantity}
            onChange={(minQuantity) => onChange({ ...value, minQuantity })}
            error={errors[`${prefix}.minQuantity`]}
          />
        </div>
      )}
    </div>
  );
}

function UnitCard({ unit, index, form, ctx, errors, onChange, onRemove }: {
  unit: UnitDraft;
  index: number;
  form: ProductForm;
  ctx: FormContext;
  errors: FormErrors;
  onChange: (unit: UnitDraft) => void;
  onRemove: () => void;
}) {
  const suggestion = suggestUnitPrice(form.price, unit.content);
  const name = unit.name || 'satuan ini';
  return (
    <li className="flex flex-col gap-3 rounded-2xl border bg-surface/60 p-4">
      <div className="flex items-center justify-between gap-2 border-b pb-2.5">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Satuan {index + 1}</h3>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Hapus satuan ${unit.name || index + 1}`}
          onClick={onRemove}
          className="min-h-12 min-w-12 text-muted-foreground hover:text-destructive"
        >
          <Trash2 aria-hidden className="size-4" />
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField
          subtle
          label="Nama satuan"
          value={unit.name}
          onChange={(e) => onChange({ ...unit, name: e.target.value })}
          error={errors[`units.${index}.name`]}
        />
        <AmountField
          label={`Isi 1 ${name}`}
          unit={form.unit}
          fractions={form.kind === 'timbang'}
          value={unit.content}
          onChange={(content) => onChange({ ...unit, content })}
          error={errors[`units.${index}.content`]}
        />
      </div>
      <RupiahField label={`Harga per ${name}`} value={unit.price} onChange={(price) => onChange({ ...unit, price })} error={errors[`units.${index}.price`]} />
      {suggestion !== null && suggestion !== unit.price && (
        <Button type="button" variant="outline" onClick={() => onChange({ ...unit, price: suggestion })}>
          Pakai {formatRupiah(suggestion)} ({unit.content || 0} × harga {form.unit})
        </Button>
      )}
      {ctx.access.wholesale && (
        <WholesaleFields
          prefix={`units.${index}.wholesale`}
          value={unit.wholesale}
          onChange={(wholesale) => onChange({ ...unit, wholesale })}
          unit={unit.name}
          fractions={false}
          errors={errors}
        />
      )}
    </li>
  );
}

export function ExtraUnits({ form, ctx, errors, setForm }: {
  form: ProductForm;
  ctx: FormContext;
  errors: FormErrors;
  setForm: SetProductForm;
}) {
  const enabled = form.units.length > 0;
  return (
    <section aria-label="Satuan lain" className="flex flex-col gap-3">
      <SwitchField
        label={`Jual dalam satuan lain (selain ${form.unit || 'satuan dasar'})`}
        description={`Misal 1 renceng isi 10 ${form.unit || 'satuan'}, atau 1 dus isi 40 ${form.unit || 'satuan'}. Stok tetap dihitung per ${form.unit || 'satuan dasar'}.`}
        checked={enabled}
        onChange={(on) => setForm((f) => ({ ...f, units: on ? (f.units.length > 0 ? f.units : [newUnit()]) : [] }))}
      />
      {enabled && (
        <div className="space-y-3">
          <ul className="flex flex-col gap-3">
            {form.units.map((unit, index) => (
              <UnitCard
                key={unit.key}
                unit={unit}
                index={index}
                form={form}
                ctx={ctx}
                errors={errors}
                onChange={(next) => setForm((f) => ({ ...f, units: f.units.map((u) => (u.key === unit.key ? next : u)) }))}
                onRemove={() => setForm((f) => ({ ...f, units: f.units.filter((u) => u.key !== unit.key) }))}
              />
            ))}
          </ul>
          <Button
            type="button"
            variant="outline"
            onClick={() => setForm((f) => ({ ...f, units: [...f.units, newUnit()] }))}
            className="w-full gap-1.5 sm:w-auto"
          >
            <Plus aria-hidden className="size-4" />
            Tambah satuan lain
          </Button>
        </div>
      )}
    </section>
  );
}
