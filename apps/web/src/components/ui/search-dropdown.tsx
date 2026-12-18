'use client';

import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { FieldError } from '@/components/ui/form-controls';
import { cn } from '@/lib/utils';

export interface SearchDropdownOption {
  value: string;
  label: string;
  hint?: string;
  /** Stays in the list whatever is typed, e.g. "not listed, type it yourself". */
  alwaysShow?: boolean;
}

interface SearchDropdownProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly SearchDropdownOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  className?: string;
  /** Size of the label, to match the other fields of the form it sits in. */
  labelClassName?: string;
}

/** Searchable dropdown selector with thin natural border and keyboard/click-outside dismissal. */
export function SearchDropdown({
  label,
  value,
  onChange,
  options,
  placeholder = 'Pilih…',
  searchPlaceholder = 'Cari…',
  emptyText = 'Tidak ada pilihan yang cocok.',
  hint,
  error,
  disabled = false,
  className,
  labelClassName,
}: SearchDropdownProps) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = useMemo(() => options.find((opt) => opt.value === value), [options, value]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter(
      (opt) =>
        opt.alwaysShow
        || opt.label.toLowerCase().includes(needle)
        || (opt.hint && opt.hint.toLowerCase().includes(needle)),
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const raf = requestAnimationFrame(() => searchRef.current?.focus());

    function handlePointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={cn('relative flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={id} className={cn('text-sm font-semibold text-foreground', labelClassName)}>
        {label}
      </label>

      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={error ? true : undefined}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={cn(
          'flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-base transition-colors',
          'hover:bg-surface/60 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20',
          'disabled:cursor-not-allowed disabled:opacity-50',
          error && 'border-destructive',
          open && 'border-ring ring-2 ring-ring/20',
        )}
      >
        <span className={cn('w-0 min-w-0 flex-1 truncate', selected ? 'font-medium text-foreground' : 'text-muted-foreground')}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          aria-hidden
          className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-150', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="absolute top-full left-0 z-50 mt-1.5 w-full overflow-hidden rounded-xl border border-border bg-card shadow-lg"
        >
          <div className="flex items-center gap-2 border-b bg-surface px-3 py-2">
            <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchPlaceholder}
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
                className="rounded-md p-0.5 text-muted-foreground hover:bg-card hover:text-foreground"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            )}
          </div>

          <ul className="max-h-60 divide-y divide-border/40 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-3.5 py-4 text-center text-xs text-muted-foreground">{emptyText}</li>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <li key={opt.value || '__empty__'}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={cn(
                        'flex min-h-12 w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-surface',
                        isSelected && 'bg-primary-soft/50 font-bold text-primary-strong',
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{opt.label}</span>
                        {opt.hint ? (
                          <span className="block truncate text-xs font-normal text-muted-foreground">{opt.hint}</span>
                        ) : null}
                      </span>
                      {isSelected ? <Check aria-hidden className="size-4 shrink-0 text-primary-strong" /> : null}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}

      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      <FieldError>{error}</FieldError>
    </div>
  );
}
