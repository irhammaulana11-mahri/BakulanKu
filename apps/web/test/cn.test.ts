import { describe, expect, it } from 'vitest';
import { cn } from '@/lib/utils';

describe('cn', () => {
  it('lets a stronger shadow replace the Card shadow', () => {
    expect(cn('shadow-card', 'shadow-sm')).toBe('shadow-sm');
    expect(cn('shadow-card', 'shadow-none')).toBe('shadow-none');
  });

  it('keeps the Card shadow when nothing replaces it, and still merges the usual classes', () => {
    expect(cn('rounded-xl shadow-card', 'p-5')).toBe('rounded-xl shadow-card p-5');
    expect(cn('rounded-xl', 'rounded-2xl')).toBe('rounded-2xl');
    expect(cn('bg-card', 'bg-surface')).toBe('bg-surface');
  });
});
