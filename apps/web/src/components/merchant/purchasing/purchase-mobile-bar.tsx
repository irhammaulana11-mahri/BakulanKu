import { formatRupiah } from '@bakulanku/shared';
import { Button } from '@/components/ui/button';

/** The fixed bar at the bottom of a phone screen: the total and the save button. */
export function PurchaseMobileBar({ formId, lineCount, total, submitting, hydrated }: {
  formId: string; lineCount: number; total: number; submitting: boolean; hydrated: boolean;
}) {
  return (
    <div className="fixed inset-x-0 bottom-16 z-30 border-t bg-card/95 px-4 py-3 shadow-card backdrop-blur lg:hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Total ({lineCount} barang)</p>
          <p className="truncate text-base font-extrabold tabular-nums text-foreground">{formatRupiah(total)}</p>
        </div>
        <Button type="submit" form={formId} loading={submitting} disabled={!hydrated} className="shrink-0">
          Simpan kulakan
        </Button>
      </div>
    </div>
  );
}
