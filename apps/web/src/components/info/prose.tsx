import type { ReactNode } from 'react';
import { FACTS, type FactName } from '@/content/facts';
import { placeholderText } from '@/lib/info';

/** Building blocks for long text pages, readable at 360px. */

export function P({ children }: { children: ReactNode }) {
  return <p className="mt-3 leading-7">{children}</p>;
}

export function List({ children, ordered = false }: { children: ReactNode; ordered?: boolean }) {
  const className = `mt-3 space-y-2 pl-5 leading-7 marker:text-muted-foreground ${ordered ? 'list-decimal' : 'list-disc'}`;
  return ordered ? <ol className={className}>{children}</ol> : <ul className={className}>{children}</ul>;
}

export function Item({ children }: { children: ReactNode }) {
  return <li className="pl-1">{children}</li>;
}

export function Sub({ children }: { children: ReactNode }) {
  return <h3 className="mt-6 text-lg font-bold leading-snug">{children}</h3>;
}

/** Term and explanation pairs, e.g. retention periods. Stacks instead of a table so 360px never scrolls sideways. */
export function Terms({ items }: { items: [term: ReactNode, detail: ReactNode][] }) {
  return (
    <dl className="mt-3 divide-y rounded-lg border bg-card">
      {items.map(([term, detail], i) => (
        <div key={i} className="px-4 py-3">
          <dt className="font-bold">{term}</dt>
          <dd className="mt-1 leading-7">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A fact from content/facts.ts: its value once decided, otherwise a placeholder nobody can miss. */
export function Fact({ name }: { name: FactName }) {
  const fact = FACTS[name];
  if (fact.value !== null) return <>{fact.value}</>;
  return (
    <mark className="rounded-sm bg-accent px-1 font-semibold text-primary-strong ring-1 ring-primary-strong box-decoration-clone">
      {placeholderText(fact)}
    </mark>
  );
}
