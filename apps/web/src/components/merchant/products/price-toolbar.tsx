import { Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Search by name or unit, and the save button on wide screens. */
export function PriceToolbar({ search, onSearchChange, showSave, changesCount, saving, onSave }: {
  search: string; onSearchChange: (value: string) => void; showSave: boolean; changesCount: number; saving: boolean; onSave: () => void;
}) {
  return (
  <div className="flex flex-col gap-3 border-b bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
    <div className="relative w-full sm:max-w-sm">
      <label htmlFor="daily-price-search" className="sr-only">Cari barang</label>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        id="daily-price-search"
        type="search"
        autoComplete="off"
        title="Cari nama barang atau satuan"
        placeholder="Cari nama barang atau satuan…"
        value={search}
        onChange={(event) => onSearchChange(event.target.value)}
        className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
      />
      {search && (
        <button
          type="button"
          onClick={() => onSearchChange('')}
          aria-label="Hapus pencarian"
          className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
        >
          <X aria-hidden className="size-4" />
        </button>
      )}
    </div>
    {showSave && (
      <Button onClick={onSave} loading={saving} disabled={changesCount === 0}>
        {changesCount === 0 ? 'Belum ada perubahan' : `Simpan ${changesCount} harga`}
      </Button>
    )}
  </div>
  );
}
