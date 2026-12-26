import { ProductPhoto } from '@/components/product-photo';
import { cn } from '@/lib/utils';

/** Extracts up to two uppercase initials from a product name for fallback avatars. */
export function getProductInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
}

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
