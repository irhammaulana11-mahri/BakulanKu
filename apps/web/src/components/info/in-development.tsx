import { Card, CardTitle } from '@/components/ui/card';

/** Features that are planned but not available yet. No dates: a date needs the Product Owner's approval. */
export function InDevelopment({ items }: { items: readonly string[] }) {
  return (
    <Card>
      <CardTitle>Dalam Pengembangan</CardTitle>
      <p className="mt-1 text-muted-foreground">Belum tersedia, dan belum ada tanggal rilisnya.</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 leading-7 marker:text-muted-foreground">
        {items.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </Card>
  );
}
