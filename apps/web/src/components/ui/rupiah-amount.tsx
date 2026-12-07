import { formatRupiah, type Rupiah } from '@bakulanku/shared';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const amountVariants = cva('font-extrabold tabular-nums tracking-tight', {
  variants: {
    size: { md: 'text-xl', lg: 'text-3xl', xl: 'text-4xl' },
    tone: { default: 'text-foreground', success: 'text-success', accent: 'text-primary-strong' },
  },
  defaultVariants: { size: 'lg', tone: 'default' },
});

type RupiahAmountProps = VariantProps<typeof amountVariants> & {
  /** Whole rupiah. */
  amount: Rupiah;
  /** Small caption above the amount, e.g. "Total final". */
  label?: string;
  className?: string;
};

/** Big, bold rupiah amount ("Rp14.000"), formatted by the shared money helper. */
export function RupiahAmount({ amount, label, size, tone, className }: RupiahAmountProps) {
  const value = <data value={amount} className={amountVariants({ size, tone })}>{formatRupiah(amount)}</data>;
  if (!label) return <span className={className}>{value}</span>;
  return (
    <span className={cn('flex flex-col', className)}>
      <span className="text-sm font-semibold text-muted-foreground">{label}</span>
      {value}
    </span>
  );
}
