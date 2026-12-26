'use client';

import { AdminTabs, type AdminTabItem } from '@/components/admin/tabs';
import { DateStepperFilter } from '@/components/merchant/date-stepper';
import { Button } from '@/components/ui/button';

export type CashTab = 'kas' | 'pengeluaran';

/** The day stepper, a way back to today, and the tabs between the cash book and the expenses. */
export function CashToolbar({ date, today, isToday, activeTab, tabItems, onDate, onTab }: {
  date: string;
  today: string;
  isToday: boolean;
  activeTab: CashTab;
  tabItems: AdminTabItem<CashTab>[];
  onDate: (date: string) => void;
  onTab: (tab: CashTab) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <DateStepperFilter value={date} onChange={onDate} today={today} />
        {!isToday && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => onDate(today)}
            className="border border-border bg-card text-sm text-foreground hover:bg-surface"
          >
            Hari ini
          </Button>
        )}
      </div>

      {tabItems.length > 1 && (
        <AdminTabs
          wrap
          ariaLabel="Tampilan buku kas"
          value={activeTab}
          onChange={onTab}
          items={tabItems}
        />
      )}
    </div>
  );
}
