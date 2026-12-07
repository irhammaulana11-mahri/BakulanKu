import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

// shadcn/ui button. Every size is at least 48px tall (Definition of Done).
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 aria-busy:disabled:opacity-100 aria-busy:cursor-progress [&_svg]:size-5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary-strong',
        outline: 'border-2 border-primary-strong bg-card text-primary-strong hover:bg-accent',
        success: 'bg-success text-success-foreground',
        destructive: 'bg-destructive text-primary-foreground',
        ghost: 'text-primary-strong hover:bg-accent',
      },
      size: {
        default: 'min-h-12 px-5 text-base',
        lg: 'min-h-14 px-6 text-lg',
        icon: 'size-12',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

type ButtonProps = ComponentProps<'button'> & VariantProps<typeof buttonVariants> & {
  asChild?: boolean;
  /** Shows a spinner and blocks repeat taps while a request is running. */
  loading?: boolean;
};

export function Button({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) return <Slot className={classes} {...props}>{children}</Slot>;
  return (
    <button className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <LoaderCircle aria-hidden className="animate-spin" />}
      {children}
    </button>
  );
}

export { buttonVariants };
