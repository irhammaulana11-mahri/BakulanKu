import { PackagePlus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** The title of the item list and the button that adds another item. */
export function NewPurchaseHeader({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-4 shadow-card">
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
          <PackagePlus aria-hidden className="size-4" />
        </span>
        <div>
          <h2 className="text-base font-extrabold">Daftar Barang Belanjaan</h2>
          <p className="text-xs text-muted-foreground">Pilih barang yang dibeli beserta jumlah dan total harganya.</p>
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={onAdd}
        className="gap-1.5"
      >
        <Plus aria-hidden className="size-4" />
        Tambah barang
      </Button>
    </div>
  );
}
