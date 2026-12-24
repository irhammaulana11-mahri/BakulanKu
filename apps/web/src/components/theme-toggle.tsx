'use client';

import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTheme, type ThemeMode } from '@/components/theme-provider';
import { cn } from '@/lib/utils';

const OPTIONS: { id: ThemeMode; label: string; hint: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Terang', hint: 'Tampilan cerah', icon: Sun },
  { id: 'dark', label: 'Gelap', hint: 'Nyaman di malam hari', icon: Moon },
  { id: 'system', label: 'Otomatis', hint: 'Ikuti pengaturan HP', icon: Monitor },
];

/** Circular theme switcher button (Light / Dark / Auto) for all app headers. */
export function ThemeToggle() {
  const { mode, resolved, setMode } = useTheme();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const ActiveIcon = mode === 'system' ? Monitor : resolved === 'dark' ? Moon : Sun;

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Ubah tema tampilan"
        title={`Tema: ${OPTIONS.find((o) => o.id === mode)?.label ?? 'Otomatis'}`}
        className="flex size-12 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <ActiveIcon aria-hidden className="size-4 text-primary-strong" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Pilih mode tampilan"
          className="absolute top-full right-0 z-40 mt-2 w-56 rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-lg"
        >
          <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Mode Tampilan
          </p>
          {OPTIONS.map(({ id, label, hint, icon: Icon }) => {
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setMode(id);
                  setOpen(false);
                }}
                className={cn(
                  'flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors',
                  active ? 'bg-primary-soft/60 text-primary-strong' : 'hover:bg-surface',
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon aria-hidden className="size-4 shrink-0" />
                  <span>
                    <span className="block text-sm font-bold">{label}</span>
                    <span className="block text-[11px] text-muted-foreground">{hint}</span>
                  </span>
                </span>
                {active && <Check aria-hidden className="size-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
