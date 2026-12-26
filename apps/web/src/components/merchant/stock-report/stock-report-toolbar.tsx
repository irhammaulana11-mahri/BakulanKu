import { Search, X } from 'lucide-react';
import { DateStepperFilter } from '@/components/merchant/date-stepper';

/** Search by product name, then a single day or a month. Changing any of them goes back to page 1 in the parent. */
export function StockReportToolbar({ search, onSearchChange, date, onDateChange, month, onMonthChange, today }: {
  search: string; onSearchChange: (value: string) => void;
  date: string; onDateChange: (value: string) => void;
  month: string; onMonthChange: (value: string) => void;
  today: string;
}) {
  return (
  <div className="flex flex-col gap-3 border-b bg-card p-4 lg:flex-row lg:items-center lg:justify-between print:hidden">
    <div className="relative w-full sm:max-w-sm">
      <label htmlFor="stock-report-search" className="sr-only">Cari nama produk</label>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        id="stock-report-search"
        type="search"
        autoComplete="off"
        title="Cari nama produk"
        value={search}
        onChange={(event) => onSearchChange(event.target.value)}
        placeholder="Cari nama produk…"
        className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-12 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
      />
      {search && (
        <button
          type="button"
          onClick={() => onSearchChange('')}
          aria-label="Hapus pencarian"
          className="absolute top-1/2 right-0 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-xl text-muted-foreground hover:bg-surface hover:text-foreground"
        >
          <X aria-hidden className="size-4" />
        </button>
      )}
    </div>

    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:shrink-0">
      <DateStepperFilter
        allowClear
        emptyLabel="Semua tanggal"
        today={today}
        value={date}
        onChange={onDateChange}
      />
      <div className="w-full sm:w-auto">
        <label htmlFor="stock-report-month" className="sr-only">Filter bulan</label>
        <input
          id="stock-report-month"
          type="month"
          title="Filter bulan laporan"
          value={month}
          max={today.slice(0, 7)}
          onChange={(event) => onMonthChange(event.target.value || today.slice(0, 7))}
          className="h-12 w-full rounded-xl border border-border bg-surface/70 px-3.5 text-sm text-foreground focus:border-primary focus:outline-none sm:w-auto"
        />
      </div>
    </div>
  </div>
  );
}
