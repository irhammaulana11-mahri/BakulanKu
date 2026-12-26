'use client';

import { useRef, useState, type ReactNode } from 'react';

/** Hover/focus tooltip rendered with fixed positioning so table overflow never clips it. */
export function IconTip({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);

  function show() {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ top: rect.top - 6, right: Math.max(8, window.innerWidth - rect.right) });
  }

  return (
    <span
      ref={ref}
      onMouseEnter={show}
      onMouseLeave={() => setPos(null)}
      onFocus={show}
      onBlur={() => setPos(null)}
      className="inline-flex"
    >
      {children}
      {pos && (
        <span
          aria-hidden
          style={{ top: pos.top, right: pos.right }}
          className="pointer-events-none fixed z-50 -translate-y-full rounded-md bg-foreground px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-background shadow-md"
        >
          {label}
        </span>
      )}
    </span>
  );
}
