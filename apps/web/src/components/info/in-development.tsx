import { Hammer } from 'lucide-react';
import { Card, CardTitle } from '@/components/ui/card';

/**
 * Features that are planned but not available yet. No dates: a date needs the Product Owner's approval.
 * It fills the width it is given, and lays the list out in columns by the width of its own box (a container query),
 * so it fits a wide landing page, a narrow help page and a phone alike.
 */
export function InDevelopment({ items }: { items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="@container">
      <Card className="border-dashed">
        <div className="flex items-start gap-3">
          <Hammer aria-hidden className="mt-1 size-5 shrink-0 text-primary-strong" />
          <div className="min-w-0 flex-1">
            <CardTitle>Dalam Pengembangan</CardTitle>
            <p className="mt-1 text-muted-foreground">Belum tersedia, dan belum ada tanggal rilisnya.</p>
            <ul className="mt-2 grid list-disc gap-x-10 space-y-1 pl-5 leading-7 marker:text-muted-foreground @xl:grid-cols-2 @4xl:grid-cols-3">
              {items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
        </div>
      </Card>
    </div>
  );
}
