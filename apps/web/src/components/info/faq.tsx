import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

/** Questions stay scannable; the answer opens with a tap. Native <details>, so it works without JavaScript. */
export function Faq({ items }: { items: [question: string, answer: ReactNode][] }) {
  return (
    <div className="mt-4 divide-y rounded-lg border bg-card">
      {items.map(([question, answer]) => (
        <details key={question} className="group px-4">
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
