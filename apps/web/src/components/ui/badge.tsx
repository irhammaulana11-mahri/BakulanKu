import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const badgeVariants = cva('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap', {
  variants: {
    tone: {
      neutral: 'bg-chip text-muted-foreground',
      warning: 'bg-primary-soft text-primary-strong',
      success: 'bg-success-soft text-success-strong',
      outline: 'border border-muted-foreground text-foreground',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

/** Small status label, e.g. "Kemasan", "Stok menipis", "Naik". Not interactive. */
export function Badge({ className, tone, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
