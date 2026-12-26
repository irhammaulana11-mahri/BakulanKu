'use client';

import { Search, X } from 'lucide-react';
import { useSay } from '@/components/merchant/merchant-store';

/** The search box above the product list, with a button to clear it. */
export function PosBillCatalogSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const say = useSay();

  return (
    <div className="relative">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        aria-label={say("Cari nama barang")}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={say("Cari nama barang…")}
        className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Hapus pencarian"
          className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface"
        >
          <X aria-hidden className="size-4" />
        </button>
      )}
    </div>
  );
}
