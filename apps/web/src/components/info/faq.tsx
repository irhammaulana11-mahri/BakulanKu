import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

type Item = [question: string, answer: ReactNode];

function Questions({ items }: { items: Item[] }) {
  return (
    <div className="divide-y rounded-lg border bg-card">
      {items.map(([question, answer]) => (
        <details key={question} className="group px-4 lg:px-6">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 font-bold leading-snug [&::-webkit-details-marker]:hidden">
            {question}
            <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="pb-4 [&>*:first-child]:mt-0">{answer}</div>
        </details>
      ))}
    </div>
  );
}

/**
 * Questions stay scannable; the answer opens with a tap. Native <details>, so it works without JavaScript.
 * `wide` lets a wide page split the list in two columns (reading order stays top to bottom, left then right);
 * a phone or tablet always gets one.
 */
export function Faq({ items, wide = false }: { items: Item[]; wide?: boolean }) {
  if (!wide) return <div className="mt-4"><Questions items={items} /></div>;
  const half = Math.ceil(items.length / 2);
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
      <Questions items={items.slice(0, half)} />
      <Questions items={items.slice(half)} />
    </div>
  );
}
