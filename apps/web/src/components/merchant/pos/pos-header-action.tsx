import { LiveStoreClock } from './pos-store-clock';
import { PosTabs, type PosTab } from './pos-tabs';

/** The clock of the stall and the Kasir / Riwayat tabs, shown beside the page title. */
export function PosHeaderAction({ storeName, tab, openBillCount, maxBills, todaySalesCount, onTabChange }: {
  storeName: string;
  tab: PosTab;
  openBillCount: number;
  maxBills: number;
  todaySalesCount: number | undefined;
  onTabChange: (tab: PosTab) => void;
}) {
  return (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-end">
      <LiveStoreClock storeName={storeName} />
      <PosTabs
        tab={tab}
        openBillCount={openBillCount}
        maxBills={maxBills}
        todaySalesCount={todaySalesCount}
        onTabChange={onTabChange}
      />
    </div>
  );
}
