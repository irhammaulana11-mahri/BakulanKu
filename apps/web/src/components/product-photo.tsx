import { cn } from '@/lib/utils';

/**
 * A product's photo at a fixed size, so the page does not jump when it arrives. Loaded only when it scrolls near (a catalogue can have
 * many), and only drawn when the product has one: no photo, no empty box.
 */
export function ProductPhoto({ url, name, className }: { url: string | null; name: string; className?: string }) {
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- our own API serves it at a small fixed size; next/image would add a second server and a second cache
    <img src={url} alt={name} loading="lazy" decoding="async" className={cn('shrink-0 rounded-lg border border-border bg-surface object-cover', className)} />
  );
}
