import { ProductPhoto } from '@/components/product-photo';
import { getProductInitials } from '@/lib/products/initials';
import { cn } from '@/lib/utils';

/** Shows the product photo when available, or a clean initials tile otherwise. */
export function ProductThumbnail({
  url,
  name,
  muted = false,
  className,
}: {
  url: string | null;
  name: string;
  muted?: boolean;
  className?: string;
}) {
  if (url) {
    return <ProductPhoto url={url} name={name} className={className} />;
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-xl border border-border font-extrabold tracking-tight select-none',
        muted ? 'bg-chip text-muted-foreground' : 'bg-primary-soft text-primary-strong',
        className,
      )}
    >
      {getProductInitials(name)}
    </span>
  );
}
