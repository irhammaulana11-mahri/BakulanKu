'use client';

import { TextField } from '@/components/ui/text-field';

/** The name of a new bill and, for laundry, how many pieces are in it. The parent keeps both. */
export function PosBillNewFields({ buyerName, nameError, pieceCountText, onBuyerName, onPieceCountText }: {
  buyerName: string;
  nameError: string | null;
  pieceCountText: string;
  onBuyerName: (value: string) => void;
  onPieceCountText: (value: string) => void;
}) {
  return (
      <div className="space-y-3">
        <TextField
          label="Nama pemesan / meja"
          value={buyerName}
          maxLength={40}
          onChange={(e) => onBuyerName(e.target.value)}
          placeholder="Contoh: Meja 2 atau Pak Budi"
          hint="2–40 huruf"
          error={nameError ?? undefined}
        />
        <div className="space-y-1.5">
          <label htmlFor="bill-piece-count" className="block text-xs font-semibold text-foreground">
            Jumlah potong (opsional)
          </label>
          <input
            id="bill-piece-count"
            type="number"
            inputMode="numeric"
            min={1}
            max={9999}
            step={1}
            value={pieceCountText}
            onChange={(e) => onPieceCountText(e.target.value)}
            placeholder="Contoh: 14 (untuk laundry)"
            className="min-h-12 w-full rounded-xl border border-border bg-card px-3 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
          />
        </div>
      </div>
  );
}
