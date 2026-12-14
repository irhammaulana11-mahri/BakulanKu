/**
 * Static brand icon rendered as <img> instead of next/image because next/image injects
 * inline `style="color:transparent"`, which violates the strict `style-src-attr` CSP.
 */
export function BrandIcon({ size = 18, className = 'shrink-0 rounded-xs' }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/bakulanku-icon.png"
      alt=""
      width={size}
      height={size}
      decoding="async"
      className={className}
    />
  );
}

/**
 * BakulanKu brand mark + wordmark.
 * Uses the generated app icon asset for the emblem and semantic theme tokens for the wordmark
 * so it adapts cleanly to both light headers and dark footers.
 */
export function BrandLogo({
  tone = 'light',
  size = 'md',
}: {
  tone?: 'light' | 'dark';
  size?: 'md' | 'lg';
}) {
  const iconSize = size === 'lg' ? 36 : 30;
  const textClass = size === 'lg' ? 'text-2xl' : 'text-lg';
  const primaryText = tone === 'dark' ? 'text-sidebar-foreground' : 'text-foreground';
  const accentText = tone === 'dark' ? 'text-primary-soft dark:text-primary-strong' : 'text-primary-strong';

  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandIcon size={iconSize} className="shrink-0 rounded-lg shadow-xs" />
      <span className={`font-extrabold tracking-tight ${textClass}`}>
        <span className={primaryText}>Bakulan</span>
        <span className={accentText}>Ku</span>
      </span>
    </span>
  );
}
