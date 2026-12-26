'use client';

/** Optional count of pieces for a laundry sale; the parent keeps the text and parses it. */
export function PosPieceCountField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="space-y-1.5 rounded-xl border border-border bg-surface/50 p-3">
      <label htmlFor="pos-piece-count" className="block text-xs font-semibold text-foreground">
        Jumlah potong (opsional)
      </label>
      <input
        id="pos-piece-count"
        type="number"
        inputMode="numeric"
        min={1}
        max={9999}
        step={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Contoh: 14 (untuk laundry)"
        className="min-h-12 w-full rounded-xl border border-border bg-card px-3 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
      />
    </div>
  );
}
