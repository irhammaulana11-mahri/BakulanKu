import { Receipt } from 'lucide-react';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { TextField } from '@/components/ui/text-field';
import { todayIsoDate } from '@/lib/merchant/cash';
import { type PurchaseErrors, type PurchaseForm } from '@/lib/merchant/purchase';

/** Date, supplier and note of the purchase. */
export function PurchaseInfoCard({ form, errors, supplierOptions, change }: {
  form: PurchaseForm; errors: PurchaseErrors; supplierOptions: { value: string; label: string }[]; change: (next: PurchaseForm) => void;
}) {
  return (
    <section aria-labelledby="info-kulakan" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-center gap-2 border-b pb-3">
        <Receipt aria-hidden className="size-4 text-primary-strong" />
        <h2 id="info-kulakan" className="text-base font-extrabold">Informasi Kulakan</h2>
      </div>

      <TextField
        subtle
        type="date"
        label="Tanggal belanja"
        max={todayIsoDate()}
        value={form.date}
        error={errors.date}
        onChange={(event) => change({ ...form, date: event.target.value })}
      />

      <SearchDropdown
        label="Pemasok (opsional)"
        value={form.supplierId}
        onChange={(value) => change({ ...form, supplierId: value })}
        options={supplierOptions}
        placeholder="Tanpa pemasok"
        searchPlaceholder="Cari nama pemasok…"
      />

      {!form.supplierId ? (
        <TextField
          subtle
          label="Atau pemasok baru"
          optional
          placeholder="Contoh: Pak Haji"
          value={form.newSupplier}
          onChange={(event) => change({ ...form, newSupplier: event.target.value })}
        />
      ) : null}

      <TextField
        subtle
        label="Catatan"
        optional
        placeholder="Contoh: Belanja pasar subuh"
        value={form.note}
        onChange={(event) => change({ ...form, note: event.target.value })}
      />
    </section>
  );
}
