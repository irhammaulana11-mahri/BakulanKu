'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSay } from '../merchant-store';

/** Previous and next page of the Kasir catalogue. */
export function PosPagination({
  currentPage, totalPages, onPrevious, onNext,
}: { currentPage: number; totalPages: number; onPrevious: () => void; onNext: () => void }) {
  const say = useSay();
  return (
    <nav aria-label={say("Halaman daftar barang")} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3 shadow-card">
      <Button
        type="button"
        variant="outline"
        disabled={currentPage <= 1}
        onClick={onPrevious}
        className="gap-1.5 border border-border bg-card text-sm text-foreground hover:bg-surface"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        Sebelumnya
      </Button>
      <span className="text-xs font-bold tabular-nums text-muted-foreground">
        Halaman {currentPage} dari {totalPages}
      </span>
      <Button
        type="button"
        variant="outline"
        disabled={currentPage >= totalPages}
        onClick={onNext}
        className="gap-1.5 border border-border bg-card text-sm text-foreground hover:bg-surface"
      >
        Berikutnya
        <ChevronRight className="size-4" aria-hidden="true" />
      </Button>
    </nav>
  );
}
